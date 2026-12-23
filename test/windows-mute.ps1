# Mutes or unmutes the default output, like the speaker button in the taskbar.
param([int]$mute = 1)
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
[Guid("5CDF2C82-841E-4546-9722-0CF74078229A"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IVol { int a(); int b(); int c(); int d(); int e(); int f(); int g(); int h(); int i(); int j(); int k(); [PreserveSig] int SetMute([MarshalAs(UnmanagedType.Bool)] bool m, IntPtr ctx); [PreserveSig] int GetMute([MarshalAs(UnmanagedType.Bool)] out bool m); }
[Guid("D666063F-1587-4E43-81F1-B948E807363F"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IDev { [PreserveSig] int Activate(ref Guid id, int ctx, IntPtr p, [MarshalAs(UnmanagedType.IUnknown)] out object o); }
[Guid("A95664D2-9614-4F35-A746-DE8DB63617E6"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] interface IEnum { int a(); [PreserveSig] int GetDefaultAudioEndpoint(int flow, int role, out IDev d); }
[ComImport, Guid("BCDE0395-E52F-467C-8E3D-C4579291692E")] class Enumerator {}
public static class Muter { public static string Set(bool m) { IDev d; ((IEnum)new Enumerator()).GetDefaultAudioEndpoint(0, 1, out d); var g = typeof(IVol).GUID; object o; d.Activate(ref g, 23, IntPtr.Zero, out o); var v = (IVol)o; int r = v.SetMute(m, IntPtr.Zero); bool now; v.GetMute(out now); return "set 0x" + r.ToString("X") + ", muted: " + now; } }
'@
[Muter]::Set($mute -eq 1)
