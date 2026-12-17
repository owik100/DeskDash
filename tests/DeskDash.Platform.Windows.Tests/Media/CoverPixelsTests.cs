using DeskDash.Core.Platform;
using DeskDash.Platform.Windows.Media;
using FluentAssertions;
using Xunit;

namespace DeskDash.Platform.Windows.Tests.Media
{
    public class CoverPixelsTests
    {
        /// <summary>A 24-bit BMP of one color, 8 × 8: a picture Windows decodes on any machine.</summary>
        private static byte[] Bmp(byte r, byte g, byte b)
        {
            const int side = 8;
            const int row = side * 3; // a multiple of 4: no padding
            var bytes = new byte[54 + row * side];
            bytes[0] = (byte)'B';
            bytes[1] = (byte)'M';
            BitConverter.GetBytes(bytes.Length).CopyTo(bytes, 2);
            BitConverter.GetBytes(54).CopyTo(bytes, 10);
            BitConverter.GetBytes(40).CopyTo(bytes, 14);
            BitConverter.GetBytes(side).CopyTo(bytes, 18);
            BitConverter.GetBytes(side).CopyTo(bytes, 22);
            BitConverter.GetBytes((short)1).CopyTo(bytes, 26);
            BitConverter.GetBytes((short)24).CopyTo(bytes, 28);
            for (var i = 54; i < bytes.Length; i += 3)
            {
                bytes[i] = b;
                bytes[i + 1] = g;
                bytes[i + 2] = r;
            }

            return bytes;
        }

        [Fact]
        public void Read_GivesTheSmallPictureAsRgba()
        {
            var pixels = CoverPixels.Read(Bmp(0x2f, 0x6f, 0x62));

            pixels.Should().NotBeNull();
            pixels!.Length.Should().Be((int)(CoverPixels.Size * CoverPixels.Size * 4));
            pixels[..4].Should().Equal(0x2f, 0x6f, 0x62, 0xff);
            CoverColor.Dominant(pixels, 4).Should().Be("#2f6f62");
        }

        [Fact]
        public void Read_NotAPicture_IsNull()
        {
            CoverPixels.Read([0x89, 0x50, 0x4e, 0x47, 1, 2, 3]).Should().BeNull();
        }
    }
}
