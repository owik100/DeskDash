using System.Net;
using System.Net.Http.Json;
using System.Text.Json.Nodes;
using FluentAssertions;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>Calendars through the whole server, on the fake platform: nothing is asked on the internet.</summary>
    public sealed class CalendarsApiTests : IAsyncDisposable
    {
        private const string Private = "https://calendar.example.com/ical/me/private-abc123/basic.ics";

        private readonly FakeServerFactory _server = new();

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        private HttpClient Admin()
        {
            var client = _server.CreateClient();
            client.DefaultRequestHeaders.AddAdmin(_server);
            return client;
        }

        private static Task<HttpResponseMessage> Add(HttpClient admin, string? url) => admin.PostAsJsonAsync("/api/admin/calendars", new { url }, Ct);

        [Fact]
        public async Task ACalendarAdded_GivesItsEvents_AndItsAddressToNobody()
        {
            using var admin = Admin();

            var response = await Add(admin, Private.Replace("https", "webcal"));
            var added = await response.Content.ReadAsStringAsync(Ct);
            var calendar = JsonNode.Parse(added)!;

            response.StatusCode.Should().Be(HttpStatusCode.OK);
            (calendar["name"]!.GetValue<string>(), calendar["host"]!.GetValue<string>(), calendar["lost"]!.GetValue<bool>()).Should().Be(("Plans of calendar.example.com", "calendar.example.com", false));
            var key = calendar["key"]!.GetValue<string>();
            var values = await _server.WaitForDataAsync(key, v => v[key]?["v"] is not null);
            values[key]!["v"]!["events"]!.AsArray().Should().NotBeEmpty();

            var file = await File.ReadAllTextAsync(Path.Combine(_server.DataDirectory, "calendars.json"), Ct);
            foreach (var text in new[] { added, await admin.GetStringAsync("/api/admin/calendars", Ct), values.ToJsonString(), file })
            {
                text.Should().NotContain("abc123");
            }
        }

        [Fact]
        public async Task ACalendarRemoved_IsGone()
        {
            using var admin = Admin();
            var id = JsonNode.Parse(await (await Add(admin, Private)).Content.ReadAsStringAsync(Ct))!["id"]!.GetValue<string>();

            (await admin.DeleteAsync($"/api/admin/calendars/{id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            (await admin.DeleteAsync($"/api/admin/calendars/{id}", Ct)).StatusCode.Should().Be(HttpStatusCode.NotFound);
            (await admin.GetStringAsync("/api/admin/calendars", Ct)).Should().Be("[]");
        }

        [Theory]
        [InlineData(null, HttpStatusCode.BadRequest)]
        [InlineData("my calendar", HttpStatusCode.BadRequest)]
        [InlineData("file:///c:/calendar.ics", HttpStatusCode.BadRequest)]
        [InlineData("https://example.com/nothing", HttpStatusCode.BadGateway)]
        public async Task WhatIsNoCalendar_IsNotAdded(string? url, HttpStatusCode status)
        {
            using var admin = Admin();
            (await Add(admin, url)).StatusCode.Should().Be(status);
            (await admin.GetStringAsync("/api/admin/calendars", Ct)).Should().Be("[]");
        }

        [Fact]
        public async Task APairedDevice_CantSeeTheList() =>
            (await _server.CreateDeviceClient().GetAsync("/api/admin/calendars", Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
    }
}
