using DeskDash.Core.Calendars;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Calendars
{
    /// <summary>What is the calendars' own; the file itself is the shared list's (FeedListTests).</summary>
    public sealed class CalendarListTests : IDisposable
    {
        private static readonly Uri Private = new("https://calendar.example.com/ical/me/private-abc123/basic.ics");

        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));

        private string File => Path.Combine(_folder, "calendars.json");

        /// <summary>Reads back only what the same user encrypted.</summary>
        private sealed class Protector(string user) : ISecretProtector
        {
            public string Protect(string secret) => user + ":" + new string([.. secret.Reverse()]);

            public string? Unprotect(string encrypted) => encrypted.StartsWith(user + ":", StringComparison.Ordinal) ? new string([.. encrypted[(user.Length + 1)..].Reverse()]) : null;
        }

        private CalendarList List(string user = "me") => new(File, new Protector(user), NullLogger<CalendarList>.Instance);

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        [Fact]
        public void ACalendarAdded_IsThereAfterARestart_AndItsAddressIsNowhereToRead()
        {
            var calendar = List().Add(Private, "Home")!;

            var again = List().All().Single();
            (again.Name, again.Host, again.Address, again.Key).Should().Be(("Home", "calendar.example.com", Private, calendar.Key));
            DataKeys.IsValidKey(again.Key).Should().BeTrue();
            CalendarList.TryParseKey(again.Key, out var id).Should().BeTrue();
            id.Should().Be(again.Id);

            System.IO.File.ReadAllText(File).Should().NotContain("abc123").And.NotContain("private");
            again.ToString().Should().Be("Home (calendar.example.com)");
        }

        [Fact]
        public void AnAddressOfAnotherUser_IsKeptAsItIs_UntilTheCalendarIsAddedAgain()
        {
            var id = List().Add(Private, "Home")!.Id;
            var other = List("other");

            other.Find(id)!.Address.Should().BeNull();
            other.Add(new Uri("https://example.com/work.ics"), "Work");
            List().Find(id)!.Address.Should().Be(Private, "writing the file kept what could not be read");

            other.Add(Private, "Home")!.Address.Should().Be(Private);
            List("other").Find(id)!.Address.Should().Be(Private);
            other.All().Should().HaveCount(2);
        }

        [Theory]
        [InlineData("{ not json")]
        [InlineData("""{ "calendars": [ { "id": "1f0a22b3c4d5", "name": "x" } ] }""")]
        [InlineData("""{ "calendars": [ { "id": "short", "name": "x", "secret": "x" } ] }""")]
        public void AFileThatCantBeRead_IsLeftAsItIs(string text)
        {
            Directory.CreateDirectory(_folder);
            System.IO.File.WriteAllText(File, text);
            var list = List();

            list.All().Should().BeEmpty();
            var add = () => list.Add(Private, "x");
            add.Should().Throw<InvalidDataException>();
            System.IO.File.ReadAllText(File).Should().Be(text);
        }

        [Theory]
        [InlineData("calendar.1f0a22b3c4d5")]
        [InlineData("feed.1f0a22b3c4d5.items")]
        [InlineData("calendar.1f0a22b3c4d5.items")]
        [InlineData("calendar.*")]
        public void OtherKeys_AreNoCalendars(string key) => CalendarList.TryParseKey(key, out _).Should().BeFalse();
    }
}
