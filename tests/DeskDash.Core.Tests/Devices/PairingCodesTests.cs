using System.Security.Cryptography;
using System.Text;
using DeskDash.Core.Devices;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Devices
{
    public sealed class PairingCodesTests
    {
        private readonly ManualTimeProvider _time = new();
        private readonly PairingCodes _codes;

        public PairingCodesTests()
        {
            _codes = new PairingCodes(_time);
        }

        [Fact]
        public void Create_GivesALongBase32Code_AndATwelveCharacterManualCode()
        {
            var code = _codes.Create();

            code.LongCode.Should().MatchRegex("^[A-Z2-7]{26}$");
            code.ManualCode.Should().MatchRegex("^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{12}$");
            code.ExpiresAt.Should().Be(_time.Now + TimeSpan.FromMinutes(5));
            _codes.Current.Should().Be(code);
        }

        [Fact]
        public void WithoutACode_NothingRedeems()
        {
            _codes.Current.Should().BeNull();
            _codes.Redeem("123456").Should().Be(RedeemResult.NoCode);
        }

        [Fact]
        public void TheLongCode_WorksOnce()
        {
            var code = _codes.Create();

            _codes.Redeem(code.LongCode).Should().Be(RedeemResult.Ok);
            _codes.Redeem(code.LongCode).Should().Be(RedeemResult.NoCode);
            _codes.Current.Should().BeNull();
        }

        [Fact]
        public void TheManualCode_WorksOnce_AlsoTypedInLowercaseWithHyphens()
        {
            var code = _codes.Create();
            var typed = string.Join('-', code.ManualCode.Chunk(4).Select(c => new string(c))).ToLowerInvariant();

            _codes.Redeem(typed).Should().Be(RedeemResult.Ok);
            _codes.Redeem(code.ManualCode).Should().Be(RedeemResult.NoCode);
        }

        [Fact]
        public void UsingOneCode_EndsTheSession_ForTheOtherToo()
        {
            var code = _codes.Create();

            _codes.Redeem(code.LongCode).Should().Be(RedeemResult.Ok);
            _codes.Redeem(code.ManualCode).Should().Be(RedeemResult.NoCode);
        }

        [Fact]
        public void SpacesAroundTheCode_AreIgnored()
        {
            var code = _codes.Create();

            _codes.Redeem($" {code.ManualCode} ").Should().Be(RedeemResult.Ok);
        }

        [Fact]
        public void AnExpiredCode_DoesNotWork()
        {
            var code = _codes.Create();
            _time.Advance(PairingCodes.Lifetime);

            _codes.Current.Should().BeNull();
            _codes.Redeem(code.LongCode).Should().Be(RedeemResult.NoCode);
            _codes.Proof("00112233445566778899aabbccddeeff", new string('a', 64)).Result.Should().Be(RedeemResult.NoCode);
        }

        [Fact]
        public void ANewCode_ReplacesTheOldOne()
        {
            var old = _codes.Create();
            PairingCode code;
            do
            {
                code = _codes.Create();
            }
            while (code.ManualCode == old.ManualCode);

            _codes.Redeem(old.ManualCode).Should().Be(RedeemResult.WrongCode);
            _codes.Redeem(code.ManualCode).Should().Be(RedeemResult.Ok);
        }

        [Fact]
        public void Cancel_ForgetsTheCode()
        {
            var code = _codes.Create();

            _codes.Cancel();

            _codes.Redeem(code.LongCode).Should().Be(RedeemResult.NoCode);
        }

        [Fact]
        public void TooManyWrongCodes_EndTheCode()
        {
            var code = _codes.Create();
            var wrong = WrongFor(code);

            for (var i = 1; i < PairingCodes.MaxWrongTries; i++)
            {
                _codes.Redeem(wrong).Should().Be(RedeemResult.WrongCode);
            }

            _codes.Redeem(wrong).Should().Be(RedeemResult.TooManyTries);
            _codes.Redeem(code.ManualCode).Should().Be(RedeemResult.NoCode, "the right code is too late now");
        }

        [Fact]
        public void ANewCode_StartsCountingTriesAgain()
        {
            var first = _codes.Create();
            var wrong = WrongFor(first);
            for (var i = 1; i < PairingCodes.MaxWrongTries; i++)
            {
                _codes.Redeem(wrong);
            }

            var code = _codes.Create();

            _codes.Redeem(wrong).Should().Be(RedeemResult.WrongCode);
            _codes.Redeem(code.LongCode).Should().Be(RedeemResult.Ok);
        }

        [Fact]
        public void Proof_IsTheHmacOfNonceAndFingerprint_KeyedWithTheManualCode()
        {
            var code = _codes.Create();
            var nonce = "00112233445566778899aabbccddeeff";
            var fingerprint = new string('a', 64);

            var (result, proof) = _codes.Proof(nonce, fingerprint);

            result.Should().Be(RedeemResult.Ok);
            using var hmac = new HMACSHA256(Encoding.UTF8.GetBytes(code.ManualCode));
            var expected = Convert.ToHexStringLower(hmac.ComputeHash(Encoding.UTF8.GetBytes(nonce + fingerprint)));
            proof.Should().Be(expected);
            _codes.Redeem(code.ManualCode).Should().Be(RedeemResult.Ok, "a proof does not use up the code");
        }

        [Fact]
        public void ProofOf_GivesTheKnownValue_TheAppComputesToo()
        {
            // Fixed values, so the app's own computation (mobile) can be tested against the same result.
            PairingCodes.ProofOf("K7QM4XPA9TRD", "00112233445566778899aabbccddeeff", string.Concat(Enumerable.Repeat("ab", 32)))
                .Should().Be("e57347fa18b163502e1df76b331fcf312d6f4a2deb6cf6a366cc118288f877d8");
        }

        [Fact]
        public void Proof_WithoutACode_GivesNone()
        {
            var (result, proof) = _codes.Proof("00112233445566778899aabbccddeeff", new string('a', 64));

            result.Should().Be(RedeemResult.NoCode);
            proof.Should().BeNull();
        }

        [Fact]
        public void Proof_CountsTowardTheLimit_AndEndsTheSession()
        {
            var code = _codes.Create();

            for (var i = 1; i < PairingCodes.MaxWrongTries; i++)
            {
                _codes.Proof("00", "ff").Result.Should().Be(RedeemResult.Ok);
            }

            _codes.Proof("00", "ff").Result.Should().Be(RedeemResult.TooManyTries);
            _codes.Redeem(code.ManualCode).Should().Be(RedeemResult.NoCode);
        }

        [Fact]
        public void ProofAndWrongCodes_ShareTheLimit()
        {
            var code = _codes.Create();
            var wrong = WrongFor(code);

            // Taking turns, all but the last try: proofs and wrong codes count alike.
            for (var i = 1; i < PairingCodes.MaxWrongTries; i++)
            {
                if (i % 2 == 1)
                {
                    _codes.Proof("00", "ff").Result.Should().Be(RedeemResult.Ok);
                }
                else
                {
                    _codes.Redeem(wrong).Should().Be(RedeemResult.WrongCode);
                }
            }

            _codes.Redeem(wrong).Should().Be(RedeemResult.TooManyTries);
            _codes.Proof("00", "ff").Result.Should().Be(RedeemResult.NoCode);
        }

        private static string WrongFor(PairingCode code) =>
            code.ManualCode == "AAAAAAAAAAAA" ? "BBBBBBBBBBBB" : "AAAAAAAAAAAA";
    }
}
