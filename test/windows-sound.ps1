# Gives the first sound device whose name matches a 7.1 format, the way the Windows speaker setup window does.
param([string]$name = 'CABLE Input')
Add-Type -TypeDefinition @'
using System; using System.Runtime.InteropServices;
[ComImport, Guid("870af99c-171d-4f9e-af0d-e63df40c2bc9")] public class PolicyClient {}
[Guid("f8679f50-850a-41cf-9c72-430f290290c8"), InterfaceType(ComInterfaceType.InterfaceIsIUnknown)] public interface IPolicy {
  [PreserveSig] int GetMixFormat([MarshalAs(UnmanagedType.LPWStr)] string id, out IntPtr f);
  [PreserveSig] int GetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id, bool def, out IntPtr f);
  [PreserveSig] int ResetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id);
  [PreserveSig] int SetDeviceFormat([MarshalAs(UnmanagedType.LPWStr)] string id, IntPtr a, IntPtr b);
}
public static class Fmt { public static string Set(string id, int ch, uint mask) {
  var p = (IPolicy)new PolicyClient(); string log = ""; foreach (int bits in new[] { 16, 24, 32 }) { IntPtr m = Marshal.AllocHGlobal(40); int box = bits == 24 ? 24 : bits;
    Marshal.WriteInt16(m, 0, unchecked((short)0xFFFE)); Marshal.WriteInt16(m, 2, (short)ch); Marshal.WriteInt32(m, 4, 48000); Marshal.WriteInt32(m, 8, 48000 * ch * box / 8); Marshal.WriteInt16(m, 12, (short)(ch * box / 8)); Marshal.WriteInt16(m, 14, (short)box); Marshal.WriteInt16(m, 16, 22); Marshal.WriteInt16(m, 18, (short)bits); Marshal.WriteInt32(m, 20, (int)mask); Marshal.Copy(new Guid("00000001-0000-0010-8000-00aa00389b71").ToByteArray(), 0, m + 24, 16);
    int r = p.SetDeviceFormat(id, m, m); log += bits + " bit: 0x" + r.ToString("X") + "  "; if (r == 0) break; } IntPtr f; p.GetDeviceFormat(id, false, out f); if (f != IntPtr.Zero) log += "now " + Marshal.ReadInt16(f, 2) + " channels at " + Marshal.ReadInt32(f, 4); return log; } }
'@
foreach ($kind in 'Render', 'Capture') { foreach ($k in Get-ChildItem "HKLM:\SOFTWARE\Microsoft\Windows\CurrentVersion\MMDevices\Audio\$kind") { $p = Get-ItemProperty "$($k.PSPath)\Properties"; $n = $p.'{a45c254e-df1c-4efd-8020-67d146a850e0},2'; $d = $p.'{b3f8fa53-0004-438e-9003-51a46e139bfc},6'; "$kind : $n ($d)"; if ("$n $d" -match 'CABLE|VB-Audio') { $x = if ($kind -eq 'Render') { '{0.0.0.00000000}.' } else { '{0.0.1.00000000}.' }; [Fmt]::Set($x + $k.PSChildName, 8, 0x63F) } } }
