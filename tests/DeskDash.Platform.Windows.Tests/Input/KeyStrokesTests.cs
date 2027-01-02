using System.Runtime.InteropServices;
using DeskDash.Core.Shortcuts;
using DeskDash.Platform.Windows.Input;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Input
{
    /// <summary>Which keys a shortcut is. Never pressed here: they would go to whatever window is in front.</summary>
    public class KeyStrokesTests
    {
        private static IReadOnlyList<KeyStroke> Of(string keys) => KeyStrokes.Of(KeyChord.Parse(keys)!, scanCode => (ushort)(0x1000 + scanCode));

        [Fact]
        public void TheModifiers_GoDownBeforeTheKey()
        {
            Of("Win+Alt+Shift+Ctrl+M").Should().Equal(new(0x11), new(0x10), new(0x12), new(0x5B, true), new('M'));
        }

        [Theory]
        [InlineData("7", 0x37, false)]
        [InlineData("Num7", 0x67, false)]
        [InlineData("F1", 0x70, false)]
        [InlineData("F24", 0x87, false)]
        [InlineData("Left", 0x25, true)]
        [InlineData("Delete", 0x2E, true)]
        [InlineData("Enter", 0x0D, false)]
        [InlineData("Comma", 0x1033, false)]
        public void AKey_HasItsCode(string keys, int code, bool extended) => Of(keys).Should().Equal(new KeyStroke((ushort)code, extended));

        [Fact]
        public void EveryKey_HasACodeOfItsOwn()
        {
            KeyChord.Keys.Select(k => Of(k).Single()).Should().OnlyHaveUniqueItems().And.OnlyContain(s => s.VirtualKey != 0);
        }

        [Fact]
        public void TheInput_IsAsLargeAsWindowsExpects() => Marshal.SizeOf<WindowsKeyboard.KeyInput>().Should().Be(40);
    }
}
