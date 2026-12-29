using System.Runtime.InteropServices;
using Windows.Graphics.Imaging;
using Windows.Storage.Streams;

namespace DeskDash.Platform.Windows.Apps;

/// <summary>A bitmap of the Windows shell as a PNG with a transparent background.</summary>
internal static partial class IconPng
{
    private static readonly TimeSpan CallTimeout = TimeSpan.FromSeconds(5);

    /// <summary>Null when it can't be read. The bitmap stays the caller's.</summary>
    public static byte[]? Encode(nint bitmap)
    {
        if (Pixels(bitmap) is not var (width, height, pixels))
        {
            return null;
        }

        ToStraightAlpha(pixels);
        using var stream = new InMemoryRandomAccessStream();
        var encoder = BitmapEncoder.CreateAsync(BitmapEncoder.PngEncoderId, stream).AsTask().WaitAsync(CallTimeout).GetAwaiter().GetResult();
        encoder.SetPixelData(BitmapPixelFormat.Bgra8, BitmapAlphaMode.Straight, (uint)width, (uint)height, 96, 96, pixels);
        encoder.FlushAsync().AsTask().WaitAsync(CallTimeout).GetAwaiter().GetResult();

        var bytes = new byte[stream.Size];
        using var reader = new DataReader(stream.GetInputStreamAt(0));
        reader.LoadAsync((uint)bytes.Length).AsTask().WaitAsync(CallTimeout).GetAwaiter().GetResult();
        reader.ReadBytes(bytes);
        return bytes;
    }

    /// <summary>
    /// The shell's pixels (blue, green, red, alpha) have the colors multiplied by the alpha already; a PNG has them whole.
    /// An icon from before there was an alpha has it 0 everywhere: such a one is all solid.
    /// </summary>
    public static void ToStraightAlpha(Span<byte> pixels)
    {
        var solid = true;
        for (var i = 3; i < pixels.Length && solid; i += 4)
        {
            solid = pixels[i] == 0;
        }

        for (var i = 0; i < pixels.Length; i += 4)
        {
            int alpha = pixels[i + 3];
            if (solid)
            {
                pixels[i + 3] = 255;
            }
            else if (alpha is > 0 and < 255)
            {
                for (var c = i; c < i + 3; c++)
                {
                    pixels[c] = (byte)Math.Min(255, ((pixels[c] * 255) + (alpha / 2)) / alpha);
                }
            }
        }
    }

    private static unsafe (int Width, int Height, byte[] Pixels)? Pixels(nint bitmap)
    {
        if (GetObject(bitmap, sizeof(Bitmap), out var info) == 0 || info.Width is <= 0 or > 1024 || Math.Abs(info.Height) is 0 or > 1024)
        {
            return null;
        }

        var height = Math.Abs(info.Height);
        // A negative height: the top row first.
        var header = new BitmapHeader { Size = (uint)sizeof(BitmapHeader), Width = info.Width, Height = -height, Planes = 1, BitsPerPixel = 32 };
        var pixels = new byte[info.Width * height * 4];
        var screen = CreateCompatibleDC(0);
        try
        {
            return GetDIBits(screen, bitmap, 0, (uint)height, pixels, ref header, 0) == height ? (info.Width, height, pixels) : null;
        }
        finally
        {
            DeleteDC(screen);
        }
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct Bitmap
    {
        public int Type;
        public int Width;
        public int Height;
        public int WidthBytes;
        public ushort Planes;
        public ushort BitsPerPixel;
        public nint Bits;
    }

    [StructLayout(LayoutKind.Sequential)]
    private struct BitmapHeader
    {
        public uint Size;
        public int Width;
        public int Height;
        public ushort Planes;
        public ushort BitsPerPixel;
        public uint Compression;
        public uint ImageSize;
        public int HorizontalResolution;
        public int VerticalResolution;
        public uint ColorsUsed;
        public uint ColorsImportant;
    }

    [LibraryImport("gdi32.dll", EntryPoint = "GetObjectW")]
    private static partial int GetObject(nint handle, int size, out Bitmap bitmap);

    [LibraryImport("gdi32.dll")]
    private static partial nint CreateCompatibleDC(nint context);

    [LibraryImport("gdi32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    private static partial bool DeleteDC(nint context);

    [LibraryImport("gdi32.dll")]
    private static partial int GetDIBits(nint context, nint bitmap, uint start, uint lines, [Out] byte[] bits, ref BitmapHeader header, uint usage);

    [LibraryImport("gdi32.dll")]
    [return: MarshalAs(UnmanagedType.Bool)]
    public static partial bool DeleteObject(nint handle);
}
