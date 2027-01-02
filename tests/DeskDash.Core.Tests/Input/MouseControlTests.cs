using DeskDash.Core.Input;
using DeskDash.Core.Platform;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Input
{
    /// <summary>What devices do with the mouse; nothing moves for real.</summary>
    public class MouseControlTests
    {
        private static readonly MouseStep Press = new(MouseStepKind.Press);
        private static readonly MouseStep Release = new(MouseStepKind.Release);

        private readonly FakeMouse _mouse = new();
        private readonly MouseControl _control;

        public MouseControlTests() => _control = new MouseControl(_mouse);

        [Fact]
        public void TheSteps_AreDoneInOrder_AndNoneGoesTooFar()
        {
            _control.Do("phone", [new(MouseStepKind.Move, 3, -4), Press, Release, new(MouseStepKind.Scroll, 0, 1_000_000)]);

            _mouse.Steps.Should().Equal(new(MouseStepKind.Move, 3, -4), Press, Release, new(MouseStepKind.Scroll, 0, MouseControl.MaxDistance));
        }

        [Fact]
        public void AButton_IsPressedOnce_AndOnlyWhoHoldsItLetsItGo()
        {
            _control.Do("phone", [Press, Press]);
            _control.Do("tablet", [Release]);
            _mouse.Steps.Should().Equal(Press);

            _control.Do("phone", [Release, Release]);
            _mouse.Steps.Should().Equal(Press, Release);
        }

        [Fact]
        public void ADeviceThatGoesAway_LeavesNoButtonDown()
        {
            var right = new MouseStep(MouseStepKind.Press, Button: MouseButton.Right);
            _control.Do("phone", [Press, right]);
            _control.Release("tablet");
            _mouse.Steps.Should().HaveCount(2);

            _control.Release("phone");
            _control.Release("phone");
            _mouse.Steps.Skip(2).Should().BeEquivalentTo([Release, right with { Kind = MouseStepKind.Release }]);
        }

        [Fact]
        public void AButtonWindowsOnlyWarnedAbout_IsStillLetGo()
        {
            _mouse.Problem = new PlatformException("The window under the pointer runs as administrator");
            _control.Invoking(c => c.Do("phone", [Press])).Should().Throw<PlatformException>();

            _mouse.Problem = null;
            _control.Release("phone");
            _mouse.Steps.Should().Equal(Release);
        }
    }
}
