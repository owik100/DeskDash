using DeskDash.Core.Devices;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Devices
{
    public sealed class BrowserPairingCodesTests
    {
        private readonly ManualTimeProvider _time = new();
        private readonly BrowserPairingCodes _codes;

        public BrowserPairingCodesTests()
        {
            _codes = new BrowserPairingCodes(_time);
        }

        [Fact]
        public void Create_GivesAnEightCharacterCode_ValidForFiveMinutes()
        {
            var code = _codes.Create();

            code.Code.Should().MatchRegex("^[ABCDEFGHJKMNPQRSTUVWXYZ23456789]{8}$");
            BrowserPairingCodes.Format(code.Code).Should().MatchRegex("^[A-Z2-9]{4}-[A-Z2-9]{4}$");
            code.ExpiresAt.Should().Be(_time.Now + TimeSpan.FromMinutes(5));
            _codes.Current.Should().Be(code);
        }

        [Fact]
        public void WithoutACode_NothingRedeems()
        {
            _codes.Current.Should().BeNull();
            _codes.Redeem("ABCD-EFGH").Should().Be(RedeemResult.NoCode);
        }

        [Fact]
        public void TheCode_WorksOnce_AlsoTypedInLowercaseWithHyphensAndSpaces()
        {
            var code = _codes.Create();
            var typed = $" {BrowserPairingCodes.Format(code.Code).ToLowerInvariant()} ";

            _codes.Redeem(typed).Should().Be(RedeemResult.Ok);
            _codes.Redeem(code.Code).Should().Be(RedeemResult.NoCode);
            _codes.Current.Should().BeNull();
        }

        [Fact]
        public void ANewCode_ReplacesTheOldOne()
        {
            var old = _codes.Create();
            var fresh = _codes.Create();

            _codes.Redeem(old.Code).Should().Be(RedeemResult.WrongCode);
            _codes.Redeem(fresh.Code).Should().Be(RedeemResult.Ok);
        }

        [Fact]
        public void Cancel_StopsTheCode()
        {
            var code = _codes.Create();

            _codes.Cancel();

            _codes.Current.Should().BeNull();
            _codes.Redeem(code.Code).Should().Be(RedeemResult.NoCode);
        }

        [Fact]
        public void AnExpiredCode_DoesNotWork()
        {
            var code = _codes.Create();
            _time.Advance(BrowserPairingCodes.Lifetime);

            _codes.Current.Should().BeNull();
            _codes.Redeem(code.Code).Should().Be(RedeemResult.NoCode);
        }

        [Fact]
        public void AWrongCode_Counts_AndTheLastTryEndsTheCode()
        {
            var code = _codes.Create();
            var wrong = code.Code == "AAAAAAAA" ? "BBBBBBBB" : "AAAAAAAA";

            for (var i = 1; i < BrowserPairingCodes.MaxWrongTries; i++)
            {
                _codes.Redeem(wrong).Should().Be(RedeemResult.WrongCode);
            }

            _codes.Redeem(wrong).Should().Be(RedeemResult.TooManyTries);
            _codes.Redeem(code.Code).Should().Be(RedeemResult.NoCode);
        }
    }
}
