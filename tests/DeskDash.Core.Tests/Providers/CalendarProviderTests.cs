using System.Text.Json.Nodes;
using DeskDash.Core.Calendars;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    /// <summary>What is the calendars' own; following, retries and the most at once are the shared base's (WeatherProviderTests).</summary>
    public sealed class CalendarProviderTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
        private readonly ManualTimeProvider _time = new();
        private readonly FakeCalendarSource _source;
        private readonly CalendarList _list;
        private readonly DataStore _store;
        private readonly DemandTracker _demand;
        private readonly CalendarProvider _calendars;

        private sealed class NoProtection : ISecretProtector
        {
            public string Protect(string secret) => secret;

            public string? Unprotect(string encrypted) => encrypted;
        }

        public CalendarProviderTests()
        {
            _source = new FakeCalendarSource(_time);
            _list = new CalendarList(Path.Combine(_folder, "calendars.json"), new NoProtection(), NullLogger<CalendarList>.Instance);
            _store = new DataStore(_time);
            _demand = new DemandTracker(_time);
            _calendars = new CalendarProvider(_source, _list, _store, _demand, _time, NullLogger<CalendarProvider>.Instance);
        }

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        private Task<bool> Refresh() => _calendars.RefreshAsync(TestContext.Current.CancellationToken);

        [Fact]
        public async Task ItsEvents_ArePublished_WithoutTheAddress()
        {
            var calendar = _list.Add(new Uri("https://example.com/private-abc/basic.ics"), "Home")!;
            var day = new DateOnly(2026, 12, 24);
            _source.Fixed = _ => new CalendarReport("Home",
            [
                new("Christmas", _time.Now, _time.Now, null, day, day.AddDays(3)),
                new("Dentist", _time.Now.AddHours(1), _time.Now.AddHours(2), "Main St 1"),
            ], new DateOnly(2026, 11, 1), new DateOnly(2027, 4, 1));
            _demand.Subscribe("phone", [calendar.Key]);

            await Refresh();

            var at = _time.Now.ToUnixTimeSeconds();
            var expected = JsonNode.Parse($$"""
                { "at": {{at}}, "title": "Home", "from": "2026-11-01", "until": "2027-04-01", "events": [
                  { "title": "Christmas", "day": "2026-12-24", "until": "2026-12-27" },
                  { "title": "Dentist", "start": {{at + 3600}}, "end": {{at + 7200}}, "place": "Main St 1" } ] }
                """);
            var json = _store.Get(calendar.Key)!.Value!.ToJsonString();
            JsonNode.DeepEquals(JsonNode.Parse(json), expected).Should().BeTrue(json);
        }

        [Fact]
        public async Task ACalendarNotInTheList_IsNotAskedFor()
        {
            _demand.Subscribe("phone", ["calendar.1f0a22b3c4d5.events"]);
            await Refresh();
            _store.Get("calendar.1f0a22b3c4d5.events")!.Value.Should().BeNull();
            _source.Requests.Should().Be(0);
        }

        [Fact]
        public async Task PlansStay_ForThreeDaysWithoutAnAnswer()
        {
            var key = _list.Add(new Uri("https://example.com/a.ics"), "Home")!.Key;
            _demand.Subscribe("phone", [key]);
            await Refresh();

            _source.Fixed = _ => throw new CalendarException("No internet.");
            _time.Advance(CalendarProvider.MaxAge);
            await Refresh();
            (_store.Get(key)!.Stale, _store.Get(key)!.Value is null).Should().Be((true, false));

            _time.Advance(TimeSpan.FromSeconds(1));
            await Refresh();
            _store.Get(key)!.Value.Should().BeNull();
        }
    }
}
