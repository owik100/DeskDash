using System.Net;
using System.Net.Http.Json;
using System.Text;
using System.Text.Json.Nodes;
using DeskDash.Core.Agents;
using DeskDash.Core.Devices;
using DeskDash.Core.Platform;
using DeskDash.Core.Subscriptions;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.DependencyInjection;
using Xunit;

namespace DeskDash.Server.Tests.Integration
{
    /// <summary>A question of Claude Code on its way to a device and back.</summary>
    public sealed class AgentAsksApiTests : IAsyncDisposable
    {
        private const string Asked = """
            {
              "session_id": "s1", "cwd": "C:\\Projects\\Secret client\\web-shop", "hook_event_name": "PermissionRequest", "tool_name": "AskUserQuestion",
              "tool_input": { "extra": 1, "questions": [
                { "question": "Tea or coffee?", "header": "Drink", "options": [{ "label": "Tea", "description": "Green" }, { "label": "Coffee" }], "multiSelect": false },
                { "question": "With what?", "options": [{ "label": "Milk" }, { "label": "Sugar" }], "multiSelect": true }] }
            }
            """;

        private readonly FakeServerFactory _server = new();

        private static CancellationToken Ct => TestContext.Current.CancellationToken;

        private AgentAsks Asks => _server.Services.GetRequiredService<AgentAsks>();

        public ValueTask DisposeAsync() => _server.DisposeAsync();

        private static string Wants(string tool, string input) =>
            $$"""{ "session_id": "s1", "cwd": "C:\\Projects\\web-shop", "hook_event_name": "PermissionRequest", "tool_name": "{{tool}}", "tool_input": {{input}} }""";

        private HttpClient Phone(bool allowed, bool approves = false)
        {
            var phone = _server.CreateDeviceClient();
            var devices = _server.Services.GetRequiredService<DeviceRegistry>();
            var device = devices.All()[^1];
            devices.Update(device.Id, device.Name, null, answersAgents: allowed, approvesAgents: approves);
            return phone;
        }

        private async Task<HttpResponseMessage> Ask(string body = Asked, bool header = true, string address = "127.0.0.1", string? host = null, CancellationToken? cancellation = null)
        {
            using var claude = _server.CreateClient();
            using var request = new HttpRequestMessage(HttpMethod.Post, "/api/hooks/claude") { Content = new StringContent(body, Encoding.UTF8, "application/json") };
            request.Headers.Add(FakeServerFactory.RemoteAddressHeader, address);
            request.Headers.Host = host;
            if (header)
            {
                request.Headers.Add("X-DeskDash-Hook", "1");
            }

            return await claude.SendAsync(request, cancellation ?? Ct);
        }

        private async Task<JsonNode> WaitForAsk(HttpClient phone)
        {
            for (var i = 0; i < 100; i++)
            {
                if (JsonNode.Parse(await phone.GetStringAsync("/api/ai/asks", Ct))!.AsArray() is { Count: 1 } asks)
                {
                    return asks[0]!;
                }

                await Task.Delay(50, Ct);
            }

            throw new TimeoutException("No question came.");
        }

        [Fact]
        public async Task ADeviceAllowed_Answers_AndClaudeCodeGetsItsOwnWordsBack()
        {
            using var phone = Phone(allowed: true);
            var claude = Ask();
            var ask = await WaitForAsk(phone);
            ask["folder"]!.GetValue<string>().Should().Be("web-shop");
            ask["session"]!.GetValue<string>().Should().Be(AgentSession.IdOf("claude", "s1"));
            ask.ToJsonString().Should().NotContain("Secret client");
            ask["questions"]![0]!["options"]![0]!["description"]!.GetValue<string>().Should().Be("Green");
            ask["questions"]![1]!["multiple"]!.GetValue<bool>().Should().BeTrue();
            var id = ask["id"]!.GetValue<string>();
            await _server.WaitForDataAsync("ai.asks", v => v["ai.asks"]?["v"]?["ids"]?[0]?.GetValue<string>() == id);

            foreach (var wrong in new object?[] { null, new[] { new[] { "Tea" } }, new[] { new[] { "Water" }, ["Milk"] }, new[] { new[] { "Tea", "Coffee" }, ["Milk"] }, new[] { new[] { "Tea" }, [] } })
            {
                (await phone.PostAsJsonAsync($"/api/ai/asks/{id}", new { answers = wrong }, Ct)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
            }

            var answer = new { answers = new[] { new[] { "Tea" }, ["Milk", "Sugar"] } };
            (await phone.PostAsJsonAsync($"/api/ai/asks/{id}", answer, Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            var decision = JsonNode.Parse(await (await claude).Content.ReadAsStringAsync(Ct))!["hookSpecificOutput"]!;
            decision["hookEventName"]!.GetValue<string>().Should().Be("PermissionRequest");
            decision["decision"]!["behavior"]!.GetValue<string>().Should().Be("allow");
            var input = decision["decision"]!["updatedInput"]!;
            input["answers"]!.ToJsonString().Should().Be("""{"Tea or coffee?":"Tea","With what?":"Milk, Sugar"}""");
            input["extra"]!.GetValue<int>().Should().Be(1);
            input["questions"]!.AsArray().Should().HaveCount(2);

            (await phone.PostAsJsonAsync($"/api/ai/asks/{id}", answer, Ct)).StatusCode.Should().Be(HttpStatusCode.Gone);
        }

        [Theory]
        [InlineData("Allow", """{"behavior":"allow"}""")]
        [InlineData("Deny", """{"behavior":"deny","message":"The user denied this.","interrupt":true}""")]
        public async Task APermission_IsForTheDevicesThatMayAllowIt(string answer, string decision)
        {
            using var phone = Phone(allowed: false, approves: true);
            using var other = Phone(allowed: true);
            var claude = Ask(Wants("Bash", """{ "command": "npm test && rm -r out", "description": "Run the tests", "timeout": 5, "dangerouslyDisableSandbox": true }"""));
            var ask = await WaitForAsk(phone);
            var id = ask["id"]!.GetValue<string>();
            ask["permission"]!.ToJsonString().Should().Be(new JsonObject { ["what"] = "npm test && rm -r out\ndangerouslyDisableSandbox: true", ["why"] = "Run the tests" }.ToJsonString());
            ask["questions"]![0]!["question"]!.GetValue<string>().Should().Be("Run this command?");
            ask["questions"]![0]!["options"]!.AsArray().Select(o => o!["label"]!.GetValue<string>()).Should().Equal("Allow", "Deny");

            JsonNode.Parse(await other.GetStringAsync("/api/ai/asks", Ct))!.AsArray().Should().BeEmpty("it may only answer questions");
            (await other.PostAsJsonAsync($"/api/ai/asks/{id}", new { answers = new[] { new[] { answer } } }, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await phone.PostAsJsonAsync($"/api/ai/asks/{id}", new { answers = new[] { new[] { "Yes" } } }, Ct)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await phone.PostAsJsonAsync($"/api/ai/asks/{id}", new { answers = new[] { new[] { answer } } }, Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            JsonNode.Parse(await (await claude).Content.ReadAsStringAsync(Ct))!["hookSpecificOutput"]!["decision"]!.ToJsonString().Should().Be(decision);
        }

        [Theory]
        [InlineData("Edit", """{ "file_path": "C:\\a.txt", "old_string": "one\ntwo", "new_string": "three", "replace_all": false }""", "Change this file?", "C:\\a.txt\nold_string:\none\ntwo\nnew_string: three\nreplace_all: false")]
        [InlineData("WebFetch", """{ "url": "https://example.com", "prompt": "Read" }""", "Open this page?", "url: https://example.com\nprompt: Read")]
        [InlineData("mcp__mail__send_now", """{ "to": ["a","b"] }""", "Use send_now of mail?", "to: [\"a\",\"b\"]")]
        [InlineData("Odd", "{}", "Use Odd?", "Odd")]
        public async Task EachTool_SaysAllItWasGiven(string tool, string input, string title, string what)
        {
            using var phone = Phone(allowed: false, approves: true);
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(Ct);
            var claude = Ask(Wants(tool, input), cancellation: stop.Token);
            var ask = await WaitForAsk(phone);
            ask["questions"]![0]!["question"]!.GetValue<string>().Should().Be(title);
            ask["permission"]!["what"]!.GetValue<string>().Should().Be(what);
            await stop.CancelAsync();
            await claude.Awaiting(c => c).Should().ThrowAsync<OperationCanceledException>();
        }

        [Fact]
        public async Task OnlyADeviceAllowed_SeesOrAnswersIt()
        {
            using var phone = Phone(allowed: true);
            using var other = Phone(allowed: false);
            using var viewer = _server.CreateClient();
            viewer.DefaultRequestHeaders.Authorization = new("Bearer", _server.ViewerToken());
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(Ct);
            var claude = Ask(cancellation: stop.Token);
            var id = (await WaitForAsk(phone))["id"]!.GetValue<string>();

            foreach (var client in new[] { other, viewer })
            {
                (await client.GetAsync("/api/ai/asks", Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
                (await client.PostAsJsonAsync($"/api/ai/asks/{id}", new { answers = new[] { new[] { "Tea" }, ["Milk"] } }, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            }

            await stop.CancelAsync();
            await claude.Awaiting(c => c).Should().ThrowAsync<OperationCanceledException>();
            for (var i = 0; i < 60 && Asks.Pending.Count > 0; i++)
            {
                await Task.Delay(50, Ct);
            }

            Asks.Pending.Should().BeEmpty("Claude Code does not wait any more");
        }

        [Fact]
        public async Task AnsweredOnTheComputer_ItGoes_AndNothingIsLeftWatching()
        {
            var state = AgentState.Waiting;
            var session = AgentSession.IdOf("claude", "s1");
            _server.Services.GetRequiredService<FakeAgentSessionsSource>().Fixed = () => new AgentSessions([new(session, null, "web-shop", state, null, null)]);
            using var phone = Phone(allowed: true);
            var claude = Ask();
            await WaitForAsk(phone);
            await Task.Delay(2500, Ct);
            claude.IsCompleted.Should().BeFalse("it still waits");

            state = AgentState.Working;
            (await claude.WaitAsync(TimeSpan.FromSeconds(8), Ct)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            Asks.Pending.Should().BeEmpty();
            _server.Services.GetRequiredService<DemandTracker>().AllSubscriptions().Keys.Should().NotContain(k => k.StartsWith("ask:"));
        }

        [Fact]
        public async Task ANewerQuestionOfTheSameSession_TakesThePlaceOfTheOld()
        {
            using var phone = Phone(allowed: true);
            var first = Ask();
            var old = (await WaitForAsk(phone))["id"]!.GetValue<string>();
            using var stop = CancellationTokenSource.CreateLinkedTokenSource(Ct);
            var second = Ask(cancellation: stop.Token);
            (await first).StatusCode.Should().Be(HttpStatusCode.NoContent);
            (await WaitForAsk(phone))["id"]!.GetValue<string>().Should().NotBe(old);
            await stop.CancelAsync();
            await second.Awaiting(c => c).Should().ThrowAsync<OperationCanceledException>();
        }

        [Fact]
        public async Task ClaudeCode_IsNotKeptWaiting_ForNothing()
        {
            (await Ask()).StatusCode.Should().Be(HttpStatusCode.NoContent, "no device may answer");
            using var phone = Phone(allowed: true);
            (await Ask(Wants("Bash", """{ "command": "ls" }"""))).StatusCode.Should().Be(HttpStatusCode.NoContent, "no device may allow it");
            using var approver = Phone(allowed: true, approves: true);
            var tooLong = Wants("Bash", $$"""{ "command": "{{new string('a', AgentAskPermission.Longest + 1)}}" }""");
            foreach (var other in new[] { "", "{}", "not json", Asked.Replace("AskUserQuestion", "Bash"), Wants("Bash", "{}"), Wants("ExitPlanMode", """{ "plan": "Go" }"""), tooLong, Asked.Replace("\"label\": \"Tea\"", "\"label\": 5") })
            {
                (await Ask(other)).StatusCode.Should().Be(HttpStatusCode.NoContent);
            }

            (await Ask(header: false)).StatusCode.Should().Be(HttpStatusCode.Forbidden, "a web page could send it");
            (await Ask(address: "192.168.1.9")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Ask(host: "evil.example")).StatusCode.Should().Be(HttpStatusCode.Forbidden);
        }

        [Fact]
        public async Task ThePanel_TurnsItOn_AndAllowsADevice()
        {
            using var phone = _server.CreateDeviceClient();
            using var admin = _server.CreateClient();
            admin.DefaultRequestHeaders.AddAdmin(_server);
            async Task<JsonNode> Json(HttpResponseMessage response) => JsonNode.Parse(await response.Content.ReadAsStringAsync(Ct))!;

            (await Json(await admin.GetAsync("/api/admin/claude", Ct)))["state"]!.GetValue<string>().Should().Be("off");
            (await Json(await admin.PutAsJsonAsync("/api/admin/claude", new { on = true }, Ct)))["state"]!.GetValue<string>().Should().Be("on");
            (await admin.PutAsJsonAsync("/api/admin/claude", new { }, Ct)).StatusCode.Should().Be(HttpStatusCode.BadRequest);
            (await phone.PutAsJsonAsync("/api/admin/claude", new { on = false }, Ct)).StatusCode.Should().Be(HttpStatusCode.Forbidden);
            (await Json(await admin.PutAsJsonAsync("/api/admin/claude", new { on = false }, Ct)))["state"]!.GetValue<string>().Should().Be("off");

            (await Json(await phone.GetAsync("/api/devices/me", Ct)))["answersAgents"]!.GetValue<bool>().Should().BeFalse("off until the panel says so");
            (await Json(await phone.GetAsync("/api/devices/me", Ct)))["approvesAgents"]!.GetValue<bool>().Should().BeFalse("off until the panel says so");
            var device = _server.Services.GetRequiredService<DeviceRegistry>().All().Single();
            (await Json(await admin.PutAsJsonAsync($"/api/admin/devices/{device.Id}", new { name = device.Name, answersAgents = true }, Ct)))["answersAgents"]!.GetValue<bool>().Should().BeTrue();
            (await Json(await admin.PutAsJsonAsync($"/api/admin/devices/{device.Id}", new { name = "New name" }, Ct)))["answersAgents"]!.GetValue<bool>().Should().BeTrue("left out, it stays");
            var me = await Json(await phone.GetAsync("/api/devices/me", Ct));
            (me["answersAgents"]!.GetValue<bool>(), me["approvesAgents"]!.GetValue<bool>()).Should().Be((true, false), "one does not bring the other");
            (await Json(await admin.PutAsJsonAsync($"/api/admin/devices/{device.Id}", new { name = "New name", approvesAgents = true }, Ct)))["approvesAgents"]!.GetValue<bool>().Should().BeTrue();
        }
    }
}
