using DeskDash.Core.Obs;
using DeskDash.Core.Platform;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Obs
{
    public sealed class ObsAccessStoreTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));

        private string File => Path.Combine(_folder, "obs.json");

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        private ObsAccessStore Store(string owner = "me") => new(File, new Reverser(owner), NullLogger<ObsAccessStore>.Instance);

        [Fact]
        public void WithNothingSaved_ItIsTheUsualPort_WithoutAPassword() => Store().Current.Should().Be(new ObsAccess(4455, null));

        [Fact]
        public void ThePassword_IsKeptEncrypted_AndReadBack()
        {
            Store().Save(4460, "secret word");

            System.IO.File.ReadAllText(File).Should().NotContain("secret word");
            Store().Current.Should().Be(new ObsAccess(4460, "secret word"));
            Store().Current.ToString().Should().NotContain("secret word");
        }

        [Fact]
        public void LeftOut_ThePasswordStays_AndEmpty_ItGoes()
        {
            var store = Store();
            store.Save(4455, "secret word");
            store.Save(4460, null).Should().Be(new ObsAccess(4460, "secret word"));
            store.Save(4460, "").Should().Be(new ObsAccess(4460, null));
            Store().Current.Password.Should().BeNull();
        }

        [Fact]
        public void SavingTheSame_GivesANewInstance_SoTheConnectionIsTriedAgain()
        {
            var store = Store();
            var before = store.Save(4455, "a");
            store.Current.Should().BeSameAs(before);
            store.Save(4455, null).Should().Be(before).And.NotBeSameAs(before);
        }

        [Fact]
        public void AFileOfAnotherUser_OrABrokenOne_HasNoPassword()
        {
            Store().Save(4460, "secret word");
            Store("someone else").Current.Should().Be(new ObsAccess(4460, null));

            System.IO.File.WriteAllText(File, "{ broken");
            Store().Current.Should().Be(new ObsAccess(4455, null));
        }

        private sealed class Reverser(string owner) : ISecretProtector
        {
            public string Protect(string secret) => $"{owner}:{new string([.. secret.Reverse()])}";

            public string? Unprotect(string encrypted) => encrypted.StartsWith($"{owner}:", StringComparison.Ordinal) ? new string([.. encrypted[(owner.Length + 1)..].Reverse()]) : null;
        }
    }
}
