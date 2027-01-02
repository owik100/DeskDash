using System.Text.Json;
using DeskDash.Core.Actions;
using DeskDash.Core.Data;
using DeskDash.Core.Platform;
using DeskDash.Core.Providers;
using DeskDash.Core.Shortcuts;
using DeskDash.Platform.Fake;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Shortcuts
{
    /// <summary>The keys, the list and shortcuts.press through the dispatcher; nothing is pressed for real.</summary>
    public sealed class ShortcutsTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));
        private readonly FakeKeyboard _keyboard = new();

        private string File => Path.Combine(_folder, "shortcuts.json");

        private ShortcutList List() => new(File, NullLogger<ShortcutList>.Instance);

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        private static KeyChord Keys(string text) => KeyChord.Parse(text)!;

        [Theory]
        [InlineData("Ctrl+C", "Ctrl+C")]
        [InlineData(" win + SHIFT + s ", "Shift+Win+S")]
        [InlineData("alt+ctrl+pageup", "Ctrl+Alt+PageUp")]
        [InlineData("f24", "F24")]
        [InlineData("Num7", "Num7")]
        [InlineData("7", "7")]
        public void Keys_AreReadInAnyOrder_AndWrittenInOne(string text, string written) => KeyChord.Parse(text)!.ToString().Should().Be(written);

        [Theory]
        [InlineData(null)]
        [InlineData("")]
        [InlineData("Ctrl")]
        [InlineData("Ctrl+")]
        [InlineData("Ctrl+Ctrl+C")]
        [InlineData("C+Ctrl")]
        [InlineData("Ctrl+A+B")]
        [InlineData("F25")]
        [InlineData("hello")]
        public void AnythingElse_IsNoShortcut(string? text) => KeyChord.Parse(text).Should().BeNull();

        [Fact]
        public void WhatOnlyTheKeyboardItselfCanPress_IsSaid()
        {
            Keys("Ctrl+Alt+Delete").Reserved.Should().NotBeNull();
            Keys("Win+L").Reserved.Should().NotBeNull();
            Keys("Ctrl+L").Reserved.Should().BeNull();
            Keys("Ctrl+Shift+Esc").Reserved.Should().BeNull();
        }

        [Fact]
        public void AShortcut_IsThereAfterARestart_AndKeepsItsIdWhenChanged()
        {
            var list = List();
            var first = list.Add(" Copy\r\n", Keys("ctrl+c"), "copy")!;
            first.Should().Be(new SavedShortcut(first.Id, "Copy", "Ctrl+C", "copy"));
            list.Add("Copy", Keys("Ctrl+C")).Should().Be(first, "it is there already");
            list.Add("", Keys("F5"))!.Name.Should().Be("F5");

            list.Change(first.Id, "Cut", Keys("Ctrl+X"), null).Should().Be(new SavedShortcut(first.Id, "Cut", "Ctrl+X"));

            List().All().Select(s => (s.Name, s.Keys)).Should().Equal(("Cut", "Ctrl+X"), ("F5", "F5"));
            list.Change("nope", "x", Keys("F1"), null).Should().BeNull();
        }

        [Fact]
        public void AFileWithSomethingElseThanKeys_IsNotRead_AndLeftAsItIs()
        {
            Directory.CreateDirectory(_folder);
            System.IO.File.WriteAllText(File, """{ "shortcuts": [ { "id": "a", "name": "x", "keys": "type this" } ] }""");

            List().All().Should().BeEmpty();
            FluentActions.Invoking(() => List().Add("Copy", Keys("Ctrl+C"))).Should().Throw<InvalidDataException>();
        }

        [Theory]
        [InlineData("mic-off", true)]
        [InlineData("../x", false)]
        [InlineData("", false)]
        public void AnIcon_IsAName(string icon, bool valid) => ShortcutList.IsIconName(icon).Should().Be(valid);

        private Task<ActionOutcome> Press(ShortcutList list, string id) =>
            new ActionDispatcher([new PressShortcutAction(list, _keyboard)], new FakePlatformCapabilities())
                .ExecuteAsync("shortcuts.press", JsonSerializer.SerializeToElement(new { value = id }), TestContext.Current.CancellationToken).AsTask();

        [Fact]
        public async Task OnlyAShortcutOfTheList_IsPressed()
        {
            var list = List();
            var copy = list.Add("Copy", Keys("Ctrl+C"))!;

            (await Press(list, copy.Id)).Ok.Should().BeTrue();
            (await Press(list, "Ctrl+V")).Code.Should().Be(ActionErrorCode.Failed);
            list.Remove(copy.Id);
            (await Press(list, copy.Id)).Ok.Should().BeFalse();

            _keyboard.Pressed.Should().Equal("Ctrl+C");
        }

        [Fact]
        public async Task WhenWindowsTakesNoKeys_TheShortcutAndTheReasonAreSaid()
        {
            var list = List();
            _keyboard.Problem = new PlatformException("The PC is locked");

            (await Press(list, list.Add("Copy", Keys("Ctrl+C"))!.Id)).Error.Should().Be("Copy: The PC is locked");
        }

        [Fact]
        public void TheList_IsSentWithItsKeysAndIcons()
        {
            var list = List();
            var copy = list.Add("Copy", Keys("Ctrl+C"), "copy")!;
            list.Add("Next", Keys("Ctrl+Tab"));
            var provider = new ShortcutsProvider(list);
            var store = new DataStore(new ManualTimeProvider());
            store.Register(provider.Keys);

            provider.Collect(store);

            var sent = store.Get(ShortcutsProvider.Key)!.Value!.AsArray();
            sent[0]!.ToJsonString().Should().Be($$"""{"id":"{{copy.Id}}","name":"Copy","keys":"Ctrl\u002BC","icon":"copy"}""");
            sent[1]!["icon"].Should().BeNull();
        }
    }
}
