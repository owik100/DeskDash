using System.Security.Cryptography;
using System.Security.Cryptography.X509Certificates;
using DeskDash.Server.Hosting;
using FluentAssertions;
using Microsoft.Extensions.Logging.Abstractions;
using Xunit;

namespace DeskDash.Server.Tests.Hosting
{
    /// <summary>The HTTPS certificate: made once, kept encrypted in the data folder, the same after a restart.</summary>
    public sealed class ServerCertificateTests : IDisposable
    {
        private readonly string _folder = Path.Combine(Path.GetTempPath(), "deskdash-tests", Guid.NewGuid().ToString("N"));

        private string File => Path.Combine(_folder, "certificate.dat");

        private ServerCertificate Open() => new(File, "TEST-PC", TimeProvider.System, NullLogger<ServerCertificate>.Instance);

        public void Dispose()
        {
            if (Directory.Exists(_folder))
            {
                Directory.Delete(_folder, recursive: true);
            }
        }

        [Fact]
        public void FirstStart_MakesAnEcdsaCertificate_WithItsKey_AndSavesIt()
        {
            using var certificate = Open();

            certificate.Current.HasPrivateKey.Should().BeTrue();
            certificate.Current.GetECDsaPublicKey().Should().NotBeNull("ECDSA P-256");
            certificate.Current.Subject.Should().Be("CN=DeskDash on TEST-PC");
            certificate.Current.NotAfter.Should().BeAfter(DateTime.Now.AddYears(19));
            System.IO.File.Exists(File).Should().BeTrue();
        }

        [Fact]
        public void TheFingerprint_IsTheSha256OfTheCertificate_InLowercaseHex()
        {
            using var certificate = Open();

            certificate.Fingerprint.Should().MatchRegex("^[0-9a-f]{64}$")
                .And.Be(Convert.ToHexStringLower(SHA256.HashData(certificate.Current.RawData)));
        }

        [Fact]
        public void TheCheckCode_IsTheFingerprintsStart_InThreeGroups()
        {
            ServerCertificate.CheckCodeOf("ab12cd34ef56789000").Should().Be("AB12 CD34 EF56");

            using var certificate = Open();
            certificate.CheckCode.Replace(" ", "").Should().Be(certificate.Fingerprint[..12].ToUpperInvariant());
        }

        [Fact]
        public void ARestart_KeepsTheCertificate_SoPairedPhonesStillTrustIt()
        {
            string first;
            using (var certificate = Open())
            {
                first = certificate.Fingerprint;
            }

            using var again = Open();

            again.Fingerprint.Should().Be(first);
            again.Current.HasPrivateKey.Should().BeTrue();
        }

        [Fact]
        public void TheFile_IsEncrypted_NotAPlainPkcs12()
        {
            using var certificate = Open();

            var bytes = System.IO.File.ReadAllBytes(File);
            var load = () => X509CertificateLoader.LoadPkcs12(bytes, null);
            load.Should().Throw<CryptographicException>("DPAPI for this Windows user wraps it");
        }

        [Fact]
        public void ADamagedFile_IsReplaced_ByANewCertificate()
        {
            string first;
            using (var certificate = Open())
            {
                first = certificate.Fingerprint;
            }

            System.IO.File.WriteAllBytes(File, [1, 2, 3]);
            using var again = Open();

            again.Fingerprint.Should().NotBe(first);
            again.Current.HasPrivateKey.Should().BeTrue();
            using var third = Open();
            third.Fingerprint.Should().Be(again.Fingerprint, "the new one was saved");
        }

        [Fact]
        public void Renew_MakesANewCertificate_SavesIt_AndSaysSo()
        {
            using var certificate = Open();
            var old = certificate.Fingerprint;
            string? told = null;
            certificate.Renewed += f => told = f;

            var renewed = certificate.Renew();

            renewed.Should().NotBe(old).And.Be(certificate.Fingerprint).And.Be(told);
            ServerCertificate.FingerprintOf(certificate.Current).Should().Be(renewed);
            using var again = Open();
            again.Fingerprint.Should().Be(renewed);
        }
    }
}
