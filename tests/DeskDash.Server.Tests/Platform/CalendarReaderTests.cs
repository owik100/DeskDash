using System.Diagnostics;
using System.Globalization;
using System.Net;
using System.Net.Http.Headers;
using System.Text;
using DeskDash.Core.Platform;
using DeskDash.Modules.Online;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Platform
{
    /// <summary>Calendars as Google, Outlook and others write them; nothing here goes to the internet. It is Thursday 24 December 2026, 10:00 in Warsaw.</summary>
    public class CalendarReaderTests
    {
        private static readonly Uri Address = new("https://calendar.example.com/ical/me/private-abc123/basic.ics");

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private sealed class Warsaw : TimeProvider
        {
            public DateTimeOffset Now { get; set; } = new(2026, 12, 24, 9, 0, 0, TimeSpan.Zero);

            public override DateTimeOffset GetUtcNow() => Now;

            public override TimeZoneInfo LocalTimeZone { get; } = TimeZoneInfo.FindSystemTimeZoneById("Europe/Warsaw");
        }

        private sealed class Site(Func<HttpRequestMessage, HttpResponseMessage> answer) : HttpMessageHandler
        {
            public int Asked { get; private set; }

            protected override Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancellationToken)
            {
                Asked++;
                return Task.FromResult(answer(request));
            }
        }

        private static HttpResponseMessage Answer(string body, string type = "text/calendar", HttpStatusCode status = HttpStatusCode.OK) =>
            new(status) { Content = new StringContent(body, Encoding.UTF8, type) };

        private static string File(string events) => $"BEGIN:VCALENDAR\nVERSION:2.0\nX-WR-CALNAME:Home\\, mine\n{events}\nEND:VCALENDAR\n".ReplaceLineEndings("\r\n");

        private static string Event(string lines, string uid = "a") => $"BEGIN:VEVENT\nUID:{uid}\nDTSTAMP:20261201T000000Z\n{lines}\nEND:VEVENT\n";

        private static Task<CalendarReport> Report(string events) => new CalendarReader(new Warsaw(), new Site(_ => Answer(File(events)))).GetAsync(Address, Ct);

        /// <summary>"12-24 09:00-10:00 Title" in Warsaw's time, or "12-24..12-26 Title" of whole days (the day after the last).</summary>
        private static async Task<string[]> Read(string events)
        {
            var zone = new Warsaw().LocalTimeZone;
            string At(DateTimeOffset time, string format) => TimeZoneInfo.ConvertTime(time, zone).ToString(format, CultureInfo.InvariantCulture);
            return [.. (await Report(events)).Events.Select(e => e.Day is { } day
                ? $"{day.ToString("MM-dd", CultureInfo.InvariantCulture)}..{e.Until!.Value.ToString("MM-dd", CultureInfo.InvariantCulture)} {e.Title}"
                : $"{At(e.Start, "MM-dd HH:mm")}-{At(e.End, "HH:mm")} {e.Title}")];
        }

        [Fact]
        public async Task EventsComeInOrder_WholeDaysFirst_FromLastMonthToTheThirdAhead()
        {
            var events = await Read(
                Event("SUMMARY:Evening\nDTSTART:20261224T170000Z\nDTEND:20261224T180000Z", "1") +
                Event("SUMMARY:This morning\nDTSTART;TZID=Europe/Warsaw:20261224T080000\nDTEND;TZID=Europe/Warsaw:20261224T083000", "2") +
                Event("SUMMARY:Christmas\nDTSTART;VALUE=DATE:20261224\nDTEND;VALUE=DATE:20261227", "3") +
                Event("SUMMARY:Trip going on\nDTSTART;VALUE=DATE:20261220\nDTEND;VALUE=DATE:20261228", "4") +
                Event("SUMMARY:Yesterday\nDTSTART;VALUE=DATE:20261223\nDTEND;VALUE=DATE:20261224", "5") +
                Event("SUMMARY:Night shift\nDTSTART:20261223T200000Z\nDTEND:20261224T050000Z", "6") +
                Event("SUMMARY:Last evening\nDTSTART:20261223T200000Z\nDTEND:20261223T210000Z", "7") +
                Event("SUMMARY:One day\nDTSTART;VALUE=DATE:20261225", "8") +
                Event("SUMMARY:Last month\nDTSTART;VALUE=DATE:20261130\nDTEND;VALUE=DATE:20261201", "10") +
                Event("SUMMARY:The first\nDTSTART;TZID=Europe/Warsaw:20261201T003000\nDURATION:PT1H", "11") +
                Event("SUMMARY:Two months ago\nDTSTART;VALUE=DATE:20261031\nDTEND;VALUE=DATE:20261101", "12") +
                Event("SUMMARY:The last\nDTSTART;TZID=Europe/Warsaw:20270331T233000\nDURATION:PT1H", "13") +
                Event("SUMMARY:Too far\nDTSTART:20270401T170000Z\nDTEND:20270401T180000Z", "9"));

            events.Should().Equal(
                "11-30..12-01 Last month",
                "12-01 00:30-01:30 The first",
                "12-20..12-28 Trip going on",
                "12-23..12-24 Yesterday",
                "12-23 21:00-22:00 Last evening",
                "12-23 21:00-06:00 Night shift",
                "12-24..12-27 Christmas",
                "12-24 08:00-08:30 This morning",
                "12-24 18:00-19:00 Evening",
                "12-25..12-26 One day",
                "03-31 23:30-00:30 The last");
        }

        [Fact]
        public async Task TheReport_SaysWhichDaysItKnows()
        {
            var report = await Report(Event("SUMMARY:x\nDTSTART:20261228T090000Z"));
            (report.From, report.Until).Should().Be((new DateOnly(2026, 11, 1), new DateOnly(2027, 4, 1)));
        }

        [Fact]
        public async Task ARepeatedEvent_KeepsItsHour_WithItsMovedAndCancelledDays()
        {
            var events = await Read(
                Event("SUMMARY:Standup\nDTSTART;TZID=Europe/Warsaw:20200707T090000\nDTEND;TZID=Europe/Warsaw:20200707T091500\nRRULE:FREQ=WEEKLY;BYDAY=MO,TU;UNTIL=20270120T000000Z\nEXDATE;TZID=Europe/Warsaw:20261228T090000") +
                Event("SUMMARY:Standup, later\nRECURRENCE-ID;TZID=Europe/Warsaw:20261229T090000\nDTSTART;TZID=Europe/Warsaw:20261230T110000\nDTEND;TZID=Europe/Warsaw:20261230T111500") +
                Event("SUMMARY:Standup\nSTATUS:CANCELLED\nRECURRENCE-ID;TZID=Europe/Warsaw:20270104T090000\nDTSTART;TZID=Europe/Warsaw:20270104T090000\nDTEND;TZID=Europe/Warsaw:20270104T091500"));

            string[] days = ["11-02", "11-03", "11-09", "11-10", "11-16", "11-17", "11-23", "11-24", "11-30", "12-01", "12-07", "12-08", "12-14", "12-15", "12-21", "12-22", "", "01-05", "01-11", "01-12", "01-18", "01-19"];
            events.Should().Equal(days.Select(day => day == "" ? "12-30 11:00-11:15 Standup, later" : $"{day} 09:00-09:15 Standup"));
        }

        [Fact]
        public async Task BirthdaysAndDailyRulesFromLongAgo_AreRead()
        {
            var events = await Read(
                Event("SUMMARY:Anna\nDTSTART;VALUE=DATE:19650101\nRRULE:FREQ=YEARLY", "1") +
                Event("SUMMARY:Pill\nDTSTART;TZID=Europe/Warsaw:19900101T200000\nDURATION:PT5M\nRRULE:FREQ=DAILY", "2") +
                Event("SUMMARY:Course\nDTSTART:20200101T080000Z\nRRULE:FREQ=DAILY;UNTIL=20200301T000000Z", "3"));

            events.Should().Contain("01-01..01-02 Anna").And.Contain("12-24 20:00-20:05 Pill").And.NotContain(e => e.Contains("Course"));
            events.Should().HaveCount(1 + 30 + 31 + 31 + 28 + 31, "a birthday, and a pill on every day from November to March");
        }

        [Theory]
        [InlineData("DTSTART;TZID=Central European Standard Time:20261228T090000", "12-28 09:00")]
        [InlineData("DTSTART;TZID=America/New_York:20261228T090000", "12-28 15:00")]
        [InlineData("DTSTART;TZID=\"America/New_York\":20261228T090000", "12-28 15:00")]
        [InlineData("DTSTART:20261228T090000Z", "12-28 10:00")]
        [InlineData("DTSTART:20261228T090000", "12-28 09:00")]
        [InlineData("DTSTART;TZID=Customized Time Zone:20261228T090000", "12-28 09:00")]
        public async Task Times_AreOfTheirZone_OrOfThisPcWhenNobodyKnowsIt(string start, string at) =>
            (await Read(Event($"SUMMARY:x\n{start}\nDURATION:PT1H"))).Single().Should().StartWith(at);

        [Fact]
        public async Task ARepeatedEventInAZoneNobodyKnows_StillEnds() =>
            (await Read(Event("SUMMARY:x\nDTSTART;TZID=Customized Time Zone:20261214T090000\nDURATION:PT1H\nRRULE:FREQ=WEEKLY;UNTIL=20270104T235959Z")))
                .Should().Equal("12-14 09:00-10:00 x", "12-21 09:00-10:00 x", "12-28 09:00-10:00 x", "01-04 09:00-10:00 x");

        [Fact]
        public async Task OneOddEvent_DoesNotLoseTheOthers_NorHoldThemUp()
        {
            var watch = Stopwatch.StartNew();
            var events = await Read(
                Event("SUMMARY:No start", "1") +
                Event("SUMMARY:Bad date\nDTSTART:2026-12-28", "2") +
                Event("SUMMARY:Bad rule\nDTSTART:20261228T090000Z\nRRULE:FREQ=SOMETIMES", "3") +
                Event("SUMMARY:Every second\nDTSTART:20000101T000000Z\nRRULE:FREQ=SECONDLY", "4") +
                Event("SUMMARY:Never\nDTSTART:20260101T000000Z\nRRULE:FREQ=DAILY;BYMONTH=2;BYMONTHDAY=31", "5") +
                "BEGIN:VEVENT\nSUMMARY:No id\nDTSTART:20261228T080000Z\nDTEND:20261228T083000Z\nEND:VEVENT\n" +
                Event("SUMMARY:Good\nDTSTART:20261228T090000Z\nDTEND:20261228T100000Z", "6"));

            events.Should().Contain("12-28 10:00-11:00 Good").And.Contain("12-28 09:00-09:30 No id");
            events.Should().NotContain(e => e.Contains("Every second") || e.Contains("Never") || e.Contains("No start"));
            watch.Elapsed.Should().BeLessThan(TimeSpan.FromSeconds(10));
        }

        [Fact]
        public async Task TitlesAndPlaces_ArePlain_AndNothingElseIsTaken()
        {
            var report = await Report(Event(
                "SUMMARY:Lunch\\, with Zoë\\nand a long li\n ne that was folded\nLOCATION:Main St 1\\; Kraków\nDESCRIPTION:The code is 1234\n" +
                "ATTENDEE;CN=Bob:mailto:bob@example.com\nDTSTART:20261228T090000Z\nDTEND:20261228T100000Z\nBEGIN:VALARM\nTRIGGER:-PT10M\nDESCRIPTION:Alarm\nSUMMARY:Alarm\nEND:VALARM") +
                Event("DTSTART:20261229T090000Z", "b"));

            report.Title.Should().Be("Home, mine");
            report.Events.Select(e => (e.Title, e.Place)).Should().Equal(("Lunch, with Zoë and a long line that was folded", "Main St 1; Kraków"), ("(No title)", null));
            report.ToJson(default).ToJsonString().Should().NotContain("1234").And.NotContain("bob");
        }

        [Fact]
        public async Task ABigCalendar_IsReadInAMoment()
        {
            var all = new StringBuilder();
            for (var i = 0; i < 10_000; i++)
            {
                var start = new DateTime(2015, 1, 1).AddHours(i * 11);
                all.Append(Event(
                    $"SUMMARY:Event {i}\nDTSTART;TZID=Europe/Warsaw:{start:yyyyMMdd'T'HHmmss}\nDTEND;TZID=Europe/Warsaw:{start.AddHours(1):yyyyMMdd'T'HHmmss}\nDESCRIPTION:{new string('d', 300)}{(i % 50 == 0 ? "\nRRULE:FREQ=WEEKLY" : "")}", $"u{i}"));
            }

            var watch = Stopwatch.StartNew();
            var report = await Report(all.ToString());

            report.Events.Count(e => e.End > new DateTimeOffset(2026, 12, 23, 23, 0, 0, TimeSpan.Zero)).Should().Be(300, "the most to come that is sent");
            report.Events.Should().HaveCount(600, "and as many of those behind").And.BeInAscendingOrder(e => e.Start);
            report.From.Should().BeOnOrAfter(DateOnly.FromDateTime(report.Events[0].Start.Date), "the days of those left out are not known").And.BeAfter(new DateOnly(2026, 11, 1));
            report.Until.Should().BeBefore(new DateOnly(2027, 4, 1)).And.BeAfter(new DateOnly(2026, 12, 24));
            watch.Elapsed.Should().BeLessThan(TimeSpan.FromSeconds(10));
        }

        [Fact]
        public async Task AnUnchangedCalendar_IsNotSentAgain_ButTheDaysMoveOn()
        {
            var site = new Site(request =>
            {
                if (request.Headers.IfNoneMatch.Count > 0)
                {
                    return new HttpResponseMessage(HttpStatusCode.NotModified);
                }

                var answer = Answer(File(Event("SUMMARY:Swim\nDTSTART:20261201T170000Z\nDTEND:20261201T180000Z\nRRULE:FREQ=DAILY")));
                answer.Headers.ETag = new EntityTagHeaderValue("\"1\"");
                return answer;
            });
            var time = new Warsaw();
            var reader = new CalendarReader(time, site);

            (await reader.GetAsync(Address, Ct)).Events[0].Start.Date.Should().Be(new DateTime(2026, 12, 1));
            time.Now += TimeSpan.FromDays(50);
            (await reader.GetAsync(Address, Ct)).Events[0].Start.Date.Should().Be(new DateTime(2027, 1, 1), "it is February");
            site.Asked.Should().Be(2);
        }

        [Fact]
        public async Task WhatIsNoCalendar_IsSaidInWords_WithoutTheAddress()
        {
            async Task<string> Problem(HttpResponseMessage answer)
            {
                var get = () => new CalendarReader(new Warsaw(), new Site(_ => answer)).GetAsync(Address, Ct);
                var message = (await get.Should().ThrowAsync<CalendarException>()).Which.Message;
                message.Should().NotContain("private");
                return message;
            }

            (await Problem(Answer("<html></html>", "text/html"))).Should().Be("calendar.example.com answered with a web page, not a calendar. Paste the address in the iCal (ICS) format.");
            (await Problem(Answer("{}", "application/json"))).Should().Be("calendar.example.com did not answer with a calendar in the iCal (ICS) format.");
            (await Problem(Answer("", status: HttpStatusCode.NotFound))).Should().Be("calendar.example.com has nothing at this address (404).");
            (await new CalendarReader(new Warsaw(), new Site(_ => Answer(File("")))).GetAsync(Address, Ct)).Events.Should().BeEmpty();
        }
    }
}
