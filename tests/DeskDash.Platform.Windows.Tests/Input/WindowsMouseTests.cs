using System.Runtime.InteropServices;
using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Input;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Input
{
    /// <summary>What Windows is asked for. Never sent here: it would move the pointer of whoever runs the tests.</summary>
    public class WindowsMouseTests
    {
        private static IEnumerable<(uint Flags, int X, int Y, int Data)> Of(bool swapped, params MouseStep[] steps) =>
            WindowsMouse.InputsOf(steps, swapped).Select(i => (i.Flags, i.X, i.Y, i.Data));

        [Fact]
        public void MovesAndTheWheel_AreWhatWindowsTakes()
        {
            Of(false, new(MouseStepKind.Move, 5, -3), new(MouseStepKind.Move), new(MouseStepKind.Scroll, -30, 120)).Should()
                .Equal((0x1, 5, -3, 0), (0x800, 0, 0, 120), (0x1000, 0, 0, -30));
        }

        [Theory]
        [InlineData(MouseButton.Left, false, 0x2, 0x4)]
        [InlineData(MouseButton.Right, false, 0x8, 0x10)]
        [InlineData(MouseButton.Middle, false, 0x20, 0x40)]
        [InlineData(MouseButton.Left, true, 0x8, 0x10)]
        [InlineData(MouseButton.Right, true, 0x2, 0x4)]
        [InlineData(MouseButton.Middle, true, 0x20, 0x40)]
        public void AButton_GoesDownAndUp_AlsoWhereTheyAreChangedOver(MouseButton button, bool swapped, uint down, uint up)
        {
            Of(swapped, new(MouseStepKind.Press, Button: button), new(MouseStepKind.Release, Button: button)).Select(i => i.Flags).Should().Equal(down, up);
        }

        [Fact]
        public void TheInput_IsAsLargeAsWindowsExpects() => Marshal.SizeOf<WindowsMouse.MouseInput>().Should().Be(40);
    }
}
