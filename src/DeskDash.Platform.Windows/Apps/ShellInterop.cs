using System.Runtime.InteropServices;

namespace DeskDash.Platform.Windows.Apps;

#pragma warning disable SYSLIB1054 // COM interfaces need the built-in marshaller, not LibraryImport.

/// <summary>The parts of the Windows shell the launcher needs: items by name, their properties and pictures.</summary>
internal static class ShellInterop
{
    public static readonly Guid AppsFolder = new("1e87508d-89c2-42f0-8a7e-645a0f50ca58");
    public static readonly Guid EnumItems = new("94f60519-2850-4924-aa5a-d15e84868039");

    /// <summary>SIGDN_NORMALDISPLAY: "OBS Studio".</summary>
    public const uint NormalDisplay = 0;

    /// <summary>SIGDN_PARENTRELATIVEPARSING: within the apps folder, the app's id (AUMID).</summary>
    public const uint ParentRelativeParsing = 0x80018001;

    public static readonly PropertyKey LinkTarget = new(new Guid("b9b4b3fc-2b51-4a42-b5d8-324146afcf25"), 2);
    public static readonly PropertyKey LinkArguments = new(new Guid("436f2667-14e2-4feb-b30a-146c53b5b674"), 100);
    public static readonly PropertyKey AppUserModelId = new(new Guid("9f4c2855-9f79-4b39-a8d0-e1d42de1d5f3"), 5);

    [DllImport("shell32.dll", ExactSpelling = true, PreserveSig = false)]
    [return: MarshalAs(UnmanagedType.Interface)]
    public static extern object SHGetKnownFolderItem(in Guid folder, uint flags, nint token, in Guid iid);

    [DllImport("shell32.dll", ExactSpelling = true, CharSet = CharSet.Unicode, PreserveSig = false)]
    [return: MarshalAs(UnmanagedType.Interface)]
    public static extern object SHCreateItemFromParsingName(string path, nint context, in Guid iid);

    [DllImport("shell32.dll", ExactSpelling = true)]
    public static extern int SHGetPropertyStoreForWindow(nint window, in Guid iid, [MarshalAs(UnmanagedType.Interface)] out IPropertyStore? store);

    [DllImport("ole32.dll", ExactSpelling = true)]
    public static extern int PropVariantClear(ref PropVariant value);

    [StructLayout(LayoutKind.Sequential, Pack = 4)]
    public readonly struct PropertyKey(Guid format, uint id)
    {
        public readonly Guid Format = format;
        public readonly uint Id = id;
    }

    /// <summary>Only what is needed to read a text out of it.</summary>
    [StructLayout(LayoutKind.Sequential)]
    public struct PropVariant
    {
        public const ushort Text = 31; // VT_LPWSTR

        public ushort Type;
        public ushort Reserved1;
        public ushort Reserved2;
        public ushort Reserved3;
        public nint Pointer;
        public nint Rest;
    }

    [StructLayout(LayoutKind.Sequential)]
    public readonly struct Size(int width, int height)
    {
        public readonly int Width = width;
        public readonly int Height = height;
    }

    [ComImport, Guid("7e9fb0d3-919f-4307-ab2e-9b1860310c93"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellItem2
    {
        // IShellItem
        [return: MarshalAs(UnmanagedType.Interface)]
        object BindToHandler(nint context, in Guid handler, in Guid iid);

        void GetParent();

        [return: MarshalAs(UnmanagedType.LPWStr)]
        string GetDisplayName(uint form);

        void GetAttributes();

        void Compare();

        // IShellItem2
        void GetPropertyStore();

        void GetPropertyStoreWithCreateObject();

        void GetPropertyStoreForKeys();

        void GetPropertyDescriptionList();

        void Update();

        void GetProperty();

        void GetClsid();

        void GetFileTime();

        void GetInt32();

        /// <summary>An error when the item has no such property.</summary>
        [PreserveSig]
        int GetString(in PropertyKey key, [MarshalAs(UnmanagedType.LPWStr)] out string? text);
    }

    [ComImport, Guid("70629033-e363-4a28-a567-0db78006e6d7"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IEnumShellItems
    {
        /// <summary>1 at the end.</summary>
        [PreserveSig]
        int Next(uint count, [MarshalAs(UnmanagedType.Interface)] out IShellItem2? item, out uint fetched);
    }

    [ComImport, Guid("bcc18b79-ba16-442f-80c4-8a59c30c463b"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IShellItemImageFactory
    {
        [PreserveSig]
        int GetImage(Size size, uint flags, out nint bitmap);
    }

    [ComImport, Guid("886d8eeb-8cf2-4446-8d02-cdba1dbdcf99"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)]
    public interface IPropertyStore
    {
        void GetCount();

        void GetAt();

        [PreserveSig]
        int GetValue(in PropertyKey key, out PropVariant value);
    }
}
