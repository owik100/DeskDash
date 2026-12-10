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
        public void Create_GivesSixDigits_ValidForFiveMinutes()
        {
            var code = _codes.Create();

            code.Code.Should().MatchRegex("^[0-9]{6}$");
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
        public void TheCode_WorksOnce()
        {
            var code = _codes.Create();

            _codes.Redeem(code.Code).Should().Be(RedeemResult.Ok);
            _codes.Redeem(code.Code).Should().Be(RedeemResult.NoCode);
            _codes.Current.Should().BeNull();
        }

        [Fact]
        public void SpacesAroundTheCode_AreIgnored()
        {
            var code = _codes.Create();

            _codes.Redeem($" {code.Code} ").Should().Be(RedeemResult.Ok);
        }

        [Fact]
        public void AnExpiredCode_DoesNotWork()
        {
            var code = _codes.Create();
            _time.Advance(PairingCodes.Lifetime);

            _codes.Current.Should().BeNull();
            _codes.Redeem(code.Code).Should().Be(RedeemResult.NoCode);
        }

        [Fact]
        public void ANewCode_ReplacesTheOldOne()
        {
            var old = _codes.Create();
            var code = NewCodeOtherThan(old.Code);

            _codes.Redeem(old.Code).Should().Be(RedeemResult.WrongCode);
            _codes.Redeem(code.Code).Should().Be(RedeemResult.Ok);
        }

        [Fact]
        public void Cancel_ForgetsTheCode()
        {
            var code = _codes.Create();

            _codes.Cancel();

            _codes.Redeem(code.Code).Should().Be(RedeemResult.NoCode);
        }

        [Fact]
        public void TooManyWrongCodes_EndTheCode()
        {
            var code = _codes.Create();
            var wrong = code.Code == "000000" ? "000001" : "000000";

            for (var i = 1; i < PairingCodes.MaxWrongTries; i++)
            {
                _codes.Redeem(wrong).Should().Be(RedeemResult.WrongCode);
            }

            _codes.Redeem(wrong).Should().Be(RedeemResult.TooManyTries);
            _codes.Redeem(code.Code).Should().Be(RedeemResult.NoCode, "the right code is too late now");
        }

        [Fact]
        public void ANewCode_StartsCountingWrongTriesAgain()
        {
            var first = _codes.Create();
            var wrong = first.Code == "000000" ? "000001" : "000000";
            for (var i = 1; i < PairingCodes.MaxWrongTries; i++)
            {
                _codes.Redeem(wrong);
            }

            var code = NewCodeOtherThan(wrong);

            _codes.Redeem(wrong).Should().Be(RedeemResult.WrongCode);
            _codes.Redeem(code.Code).Should().Be(RedeemResult.Ok);
        }

        /// <summary>One in a million new codes is the same as the old one; tests must not depend on that.</summary>
        private PairingCode NewCodeOtherThan(string other)
        {
            PairingCode code;
            do
            {
                code = _codes.Create();
            }
            while (code.Code == other);

            return code;
        }
    }
}
