using DeskDash.Core.Platform;
using FluentAssertions;
using Xunit;

namespace DeskDash.Core.Tests.Providers
{
    public class CoverColorTests
    {
        /// <summary>RGB pixels: count of each color, in order.</summary>
        private static byte[] Rgb(params (int Count, int R, int G, int B)[] parts) =>
            parts.SelectMany(p => Enumerable.Repeat(new[] { (byte)p.R, (byte)p.G, (byte)p.B }, p.Count).SelectMany(x => x)).ToArray();

        [Fact]
        public void OneColor_IsThatColor()
        {
            CoverColor.Dominant(Rgb((100, 0x2f, 0x6f, 0x62)), 3).Should().Be("#2f6f62");
        }

        [Fact]
        public void CloseColors_GiveTheirMean()
        {
            CoverColor.Dominant(Rgb((1, 200, 40, 40), (1, 210, 50, 45)), 3).Should().Be("#cd2d2b");
        }

        [Fact]
        public void TheBiggestPart_Wins()
        {
            CoverColor.Dominant(Rgb((60, 40, 90, 200), (40, 220, 120, 30)), 3).Should().Be("#285ac8");
        }

        [Fact]
        public void AColorfulPart_CountsMoreThanABiggerGreyOne()
        {
            CoverColor.Dominant(Rgb((70, 128, 128, 128), (30, 40, 90, 200)), 3).Should().Be("#285ac8");
        }

        [Fact]
        public void ADarkCoverWithARedTitle_IsRed()
        {
            CoverColor.Dominant(Rgb((85, 10, 10, 12), (15, 200, 30, 30)), 3).Should().Be("#c81e1e");
        }

        [Fact]
        public void AnAllDarkCover_StaysDark()
        {
            CoverColor.Dominant(Rgb((97, 10, 10, 12), (3, 200, 30, 30)), 3).Should().Be("#0a0a0c");
        }

        [Fact]
        public void AWhiteCoverWithBlueText_IsBlue()
        {
            CoverColor.Dominant(Rgb((80, 250, 250, 248), (20, 30, 60, 180)), 3).Should().Be("#1e3cb4");
        }

        [Fact]
        public void SeeThroughPixels_AreLeftOut()
        {
            byte[] rgba = [255, 0, 0, 0, 255, 0, 0, 20, 0, 160, 60, 255];
            CoverColor.Dominant(rgba, 4).Should().Be("#00a03c");
        }

        [Fact]
        public void NoOpaquePixel_IsNull()
        {
            CoverColor.Dominant([], 3).Should().BeNull();
            CoverColor.Dominant([255, 0, 0, 0], 4).Should().BeNull();
        }

        [Fact]
        public void OtherChannelCounts_AreRefused()
        {
            var act = () => CoverColor.Dominant([1, 2], 2);
            act.Should().Throw<ArgumentOutOfRangeException>();
        }
    }
}
