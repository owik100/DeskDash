using DeskDash.Core.Channels;
using DeskDash.Core.Platform;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Core.Tests.Channels
{
    public sealed class YouTubeKeyStoreTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));

        private string File => Path.Combine(_folder, "youtube.json");

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        private YouTubeKeyStore Store(string owner = "me") => new(File, new Reverser(owner), NullLogger<YouTubeKeyStore>.Instance);

        [Fact]
        public void TheKey_IsKeptEncrypted_ReadBack_AndRemoved()
        {
            Store().Current.Should().BeNull();
            Store().Save("AIza-example");

            System.IO.File.ReadAllText(File).Should().NotContain("AIza-example");
            Store().Current.Should().Be("AIza-example");
            Store("someone else").Current.Should().BeNull();

            var store = Store();
            store.Save(null);
            store.Current.Should().BeNull();
            System.IO.File.Exists(File).Should().BeFalse();
            store.Save(null);
        }

        [Fact]
        public void AFileThatCantBeRead_CountsAsNone_AndIsWrittenAnew()
        {
            Directory.CreateDirectory(_folder);
            System.IO.File.WriteAllText(File, "{ nope");
            var store = Store();
            store.Current.Should().BeNull();
            store.Save("AIza-example");
            Store().Current.Should().Be("AIza-example");
        }

        [Theory]
        [InlineData("AIzaSy-abc_123", true)]
        [InlineData("", false)]
        [InlineData("two words", false)]
        [InlineData("line\nbreak", false)]
        [InlineData("klucz-ł", false)]
        public void OnlyWhatFitsInAHeader_IsAKey(string text, bool isKey) => YouTubeKeyStore.IsKey(text).Should().Be(isKey);

        private sealed class Reverser(string owner) : ISecretProtector
        {
            public string Protect(string secret) => $"{owner}|{new string([.. secret.Reverse()])}";

            public string? Unprotect(string encrypted) =>
                encrypted.StartsWith($"{owner}|", StringComparison.Ordinal) ? new string([.. encrypted[(owner.Length + 1)..].Reverse()]) : null;
        }
    }
}
