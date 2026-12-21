using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Actions
{
    public class ActionDispatcherTests
    {
        private readonly FakePlatformCapabilities _capabilities = new();

        /// <summary>Records the value it got; can throw instead.</summary>
        private sealed class TestAction(ActionInfo info, Exception? throws = null) : IActionHandler
        {
            public ActionInfo Info { get; } = info;

            public List<string> Received { get; } = [];

            public ValueTask<ActionOutcome> ExecuteAsync(JsonElement value, CancellationToken cancellationToken)
            {
                if (throws is not null)
                {
                    throw throws;
                }

                Received.Add(value.ValueKind == JsonValueKind.Undefined ? "<none>" : value.GetRawText());
                return ValueTask.FromResult(ActionOutcome.Success);
            }
        }

        private static TestAction Number(double? min = 0, double? max = 100) =>
            new(new ActionInfo("test.number", "Number", new ActionValue(DataValueType.Number, min, max)));

        private ActionDispatcher Dispatcher(params IActionHandler[] handlers) => new(handlers, _capabilities);

        private static JsonElement Json(string json) => JsonDocument.Parse(json).RootElement;

        // ---------- registration ----------

        [Theory]
        [InlineData("audio.setVolume")]
        [InlineData("user.obs-start")]
        [InlineData("system.shutdown")]
        [InlineData("a")]
        public void ValidIds(string id) => ActionDispatcher.IsValidId(id).Should().BeTrue();

        [Theory]
        [InlineData("")]
        [InlineData("Audio.setVolume")]
        [InlineData("audio..setVolume")]
        [InlineData("audio.setVolume.")]
        [InlineData("audio.*")]
        [InlineData("audio set")]
        public void InvalidIds(string id) => ActionDispatcher.IsValidId(id).Should().BeFalse();

        [Fact]
        public void RegisteringTheSameIdTwice_Throws()
        {
            var act = () => Dispatcher(Number(), Number());

            act.Should().Throw<ArgumentException>().WithMessage("*test.number*twice*");
        }

        [Fact]
        public void RegisteringAnInvalidId_Throws()
        {
            var act = () => Dispatcher(new TestAction(new ActionInfo("Bad Id", "x")));

            act.Should().Throw<ArgumentException>();
        }

        [Fact]
        public void ClassOf_ReportsEachActionsClass()
        {
            var dispatcher = Dispatcher(
                new TestAction(new ActionInfo("test.light", "")),
                new TestAction(new ActionInfo("test.strong", "", Class: ActionClass.Strong)));

            dispatcher.ClassOf("test.light").Should().Be(ActionClass.Light);
            dispatcher.ClassOf("test.strong").Should().Be(ActionClass.Strong);
            dispatcher.ClassOf("test.nope").Should().BeNull();
            dispatcher.ClassOf(null).Should().BeNull();
        }

        [Fact]
        public void Actions_AreSortedById()
        {
            var dispatcher = Dispatcher(new TestAction(new ActionInfo("b.x", "")), new TestAction(new ActionInfo("a.y", "")));

            dispatcher.Actions.Select(a => a.Id).Should().Equal("a.y", "b.x");
        }

        // ---------- running ----------

        [Fact]
        public async Task UnknownAction_Fails()
        {
            var outcome = await Dispatcher(Number()).ExecuteAsync("test.nope", null, TestContext.Current.CancellationToken);

            outcome.Code.Should().Be(ActionErrorCode.UnknownAction);
            outcome.Error.Should().Be("Unknown action: test.nope");
        }

        [Fact]
        public async Task ValidValue_IsPassedToTheHandler()
        {
            var action = Number();

            var outcome = await Dispatcher(action).ExecuteAsync("test.number", Json("""{ "value": 30.5, "extra": 1 }"""), TestContext.Current.CancellationToken);

            outcome.Should().Be(ActionOutcome.Success);
            action.Received.Should().Equal("30.5");
        }

        [Theory]
        [InlineData(null)]
        [InlineData("{}")]
        [InlineData("""{ "value": null }""")]
        [InlineData("""{ "value": "30" }""")]
        [InlineData("""{ "value": true }""")]
        [InlineData("""{ "value": -1 }""")]
        [InlineData("""{ "value": 100.1 }""")]
        [InlineData("[30]")]
        [InlineData("30")]
        public async Task WrongValue_FailsWithoutRunningTheHandler(string? args)
        {
            var action = Number();

            var outcome = await Dispatcher(action).ExecuteAsync("test.number", args is null ? null : Json(args), TestContext.Current.CancellationToken);

            outcome.Code.Should().Be(ActionErrorCode.InvalidArguments);
            outcome.Error.Should().NotBeNullOrEmpty();
            action.Received.Should().BeEmpty();
        }

        [Fact]
        public async Task NumberOutOfRange_SaysTheRange()
        {
            var outcome = await Dispatcher(Number()).ExecuteAsync("test.number", Json("""{ "value": 150 }"""), TestContext.Current.CancellationToken);

            outcome.Error.Should().Be("\"value\" of test.number must be between 0 and 100");
        }

        [Fact]
        public async Task NumberWithoutRange_AcceptsAnyNumber()
        {
            var action = Number(min: null, max: null);

            var outcome = await Dispatcher(action).ExecuteAsync("test.number", Json("""{ "value": -1e9 }"""), TestContext.Current.CancellationToken);

            outcome.Ok.Should().BeTrue();
        }

        [Theory]
        [InlineData(DataValueType.Bool, "true", true)]
        [InlineData(DataValueType.Bool, "0", false)]
        [InlineData(DataValueType.String, "\"fake-hdmi\"", true)]
        [InlineData(DataValueType.String, "\"\"", false)]
        [InlineData(DataValueType.String, "5", false)]
        [InlineData(DataValueType.Object, "{\"a\":1}", true)]
        [InlineData(DataValueType.Object, "[1]", false)]
        [InlineData(DataValueType.List, "[1]", true)]
        [InlineData(DataValueType.List, "{}", false)]
        public async Task ValueType_IsChecked(DataValueType type, string value, bool ok)
        {
            var action = new TestAction(new ActionInfo("test.typed", "", new ActionValue(type)));

            var outcome = await Dispatcher(action).ExecuteAsync("test.typed", Json($$"""{ "value": {{value}} }"""), TestContext.Current.CancellationToken);

            outcome.Ok.Should().Be(ok);
        }

        [Theory]
        [InlineData(null)]
        [InlineData("{}")]
        [InlineData("""{ "value": 5 }""")]
        public async Task ActionWithoutValue_IgnoresWhateverIsSent(string? args)
        {
            var action = new TestAction(new ActionInfo("test.plain", ""));

            var outcome = await Dispatcher(action).ExecuteAsync("test.plain", args is null ? null : Json(args), TestContext.Current.CancellationToken);

            outcome.Ok.Should().BeTrue();
            action.Received.Should().Equal("<none>");
        }

        [Fact]
        public async Task UnavailableFeature_FailsWithTheReason()
        {
            _capabilities.Set(PlatformFeature.AudioVolume, CapabilityStatus.NeedsSetup("Install the audio extension"));
            var action = new TestAction(new ActionInfo("test.audio", "", Feature: PlatformFeature.AudioVolume));

            var outcome = await Dispatcher(action).ExecuteAsync("test.audio", null, TestContext.Current.CancellationToken);

            outcome.Code.Should().Be(ActionErrorCode.Unavailable);
            outcome.Error.Should().Contain("Install the audio extension");
            action.Received.Should().BeEmpty();
        }

        [Fact]
        public async Task PlatformException_BecomesFailedWithItsMessage()
        {
            var action = new TestAction(new ActionInfo("test.fail", ""), new PlatformException("No default audio output device"));

            var outcome = await Dispatcher(action).ExecuteAsync("test.fail", null, TestContext.Current.CancellationToken);

            outcome.Should().Be(ActionOutcome.Fail(ActionErrorCode.Failed, "No default audio output device"));
        }

        [Fact]
        public async Task ArgumentException_BecomesInvalidArguments()
        {
            var action = new TestAction(new ActionInfo("test.fail", ""), new ArgumentOutOfRangeException("level"));

            var outcome = await Dispatcher(action).ExecuteAsync("test.fail", null, TestContext.Current.CancellationToken);

            outcome.Code.Should().Be(ActionErrorCode.InvalidArguments);
        }

        [Fact]
        public async Task UnexpectedException_BecomesInternalWithoutDetails()
        {
            var action = new TestAction(new ActionInfo("test.fail", ""), new InvalidOperationException("secret path C:\\Users"));

            var outcome = await Dispatcher(action).ExecuteAsync("test.fail", null, TestContext.Current.CancellationToken);

            outcome.Code.Should().Be(ActionErrorCode.Internal);
            outcome.Error.Should().NotContain("secret");
        }
    }
}
