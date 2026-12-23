// The Windows side of 7.1 game sound: finds sound devices, gives one a 7.1 format, makes it the default, and records
// everything played to it, all channels apart. Small on purpose; the app starts it once per job and reads its output.
//   list                      every output, as JSON lines
//   set71 <id>                7.1 at 48 kHz, reported to games
//   format <id> <ch> <mask> <bits> <rate>   puts an earlier format back
//   volume <id> <0 to 1>      the device's own Windows volume
//   roles                     the default outputs and microphones, as JSON
//   role <id> <0, 1 or 2>     gives a device one of those roles back
//   default <id>              makes it the Windows default
//   players                   which programs have sound open, and on which output, as JSON lines
//   capture <id>              a JSON line, then 32-bit float samples until stdin closes; the device's volume goes to stderr
//   tone <id>                 a short sound from each channel in turn, played the way a game would
//   install <setup.exe>       runs the virtual device's own installer, with the Windows permission prompt
#define WIN32_LEAN_AND_MEAN
#define NOMINMAX
#include <initguid.h>
#include <windows.h>
#include <mmdeviceapi.h>
#include <audioclient.h>
#include <endpointvolume.h>
#include <audiopolicy.h>
#include <mmreg.h>
#include <ks.h>
#include <ksmedia.h>
#include <propsys.h>
#include <shellapi.h>
#include <timeapi.h>
#include <fcntl.h>
#include <io.h>
#include <cmath>
#include <cstdio>
#include <cstring>
#include <string>
#include <vector>

static const PROPERTYKEY NAME = {{0xa45c254e, 0xdf1c, 0x4efd, {0x80, 0x20, 0x67, 0xd1, 0x46, 0xa8, 0x50, 0xe0}}, 14};
static const PROPERTYKEY SPEAKERS = {{0x1da5d803, 0xd492, 0x4edd, {0x8c, 0x23, 0xe0, 0xc0, 0xff, 0xee, 0x7f, 0x0e}}, 3};
static const PROPERTYKEY FULLRANGE = {{0x1da5d803, 0xd492, 0x4edd, {0x8c, 0x23, 0xe0, 0xc0, 0xff, 0xee, 0x7f, 0x0e}}, 6};
static const CLSID POLICY_CLASS = {0x870af99c, 0x171d, 0x4f9e, {0xaf, 0x0d, 0xe6, 0x3d, 0xf4, 0x0c, 0x2b, 0xc9}};
static const IID POLICY_IID = {0xf8679f50, 0x850a, 0x41cf, {0x9c, 0x72, 0x43, 0x0f, 0x29, 0x02, 0x90, 0xc8}};
struct IPolicyConfig : public IUnknown {
  virtual HRESULT STDMETHODCALLTYPE GetMixFormat(PCWSTR, WAVEFORMATEX **) = 0;
  virtual HRESULT STDMETHODCALLTYPE GetDeviceFormat(PCWSTR, INT, WAVEFORMATEX **) = 0;
  virtual HRESULT STDMETHODCALLTYPE ResetDeviceFormat(PCWSTR) = 0;
  virtual HRESULT STDMETHODCALLTYPE SetDeviceFormat(PCWSTR, WAVEFORMATEX *, WAVEFORMATEX *) = 0;
  virtual HRESULT STDMETHODCALLTYPE GetProcessingPeriod(PCWSTR, INT, INT64 *, INT64 *) = 0;
  virtual HRESULT STDMETHODCALLTYPE SetProcessingPeriod(PCWSTR, INT64 *) = 0;
  virtual HRESULT STDMETHODCALLTYPE GetShareMode(PCWSTR, void *) = 0;
  virtual HRESULT STDMETHODCALLTYPE SetShareMode(PCWSTR, void *) = 0;
  virtual HRESULT STDMETHODCALLTYPE GetPropertyValue(PCWSTR, INT, const PROPERTYKEY &, PROPVARIANT *) = 0;
  virtual HRESULT STDMETHODCALLTYPE SetPropertyValue(PCWSTR, INT, const PROPERTYKEY &, PROPVARIANT *) = 0;
  virtual HRESULT STDMETHODCALLTYPE SetDefaultEndpoint(PCWSTR, ERole) = 0;
  virtual HRESULT STDMETHODCALLTYPE SetEndpointVisibility(PCWSTR, INT) = 0;
};
static const DWORD MASK71 = KSAUDIO_SPEAKER_7POINT1_SURROUND;

static int fail(const char *what, HRESULT hr) { fprintf(stderr, "%s failed (0x%08lx)\n", what, (unsigned long)hr); return 1; }
static std::string utf8(const wchar_t *w) { int n = WideCharToMultiByte(CP_UTF8, 0, w, -1, nullptr, 0, nullptr, nullptr); std::string s(n > 0 ? n - 1 : 0, 0); if (n > 1) WideCharToMultiByte(CP_UTF8, 0, w, -1, &s[0], n, nullptr, nullptr); return s; }
static std::string json(const std::string &s) { std::string o = "\""; for (unsigned char c : s) { if (c == '"' || c == '\\') { o += '\\'; o += (char)c; } else if (c < 32) o += ' '; else o += (char)c; } return o + "\""; }
static DWORD maskOf(const WAVEFORMATEX *f) { return f->wFormatTag == WAVE_FORMAT_EXTENSIBLE ? ((const WAVEFORMATEXTENSIBLE *)f)->dwChannelMask : f->nChannels == 1 ? 4 : 3; }
static WAVEFORMATEXTENSIBLE make(int channels, DWORD mask, int bits, int valid, int rate, bool flt = false) {
  WAVEFORMATEXTENSIBLE f = {}; f.Format.wFormatTag = WAVE_FORMAT_EXTENSIBLE; f.Format.nChannels = (WORD)channels; f.Format.nSamplesPerSec = rate; f.Format.wBitsPerSample = (WORD)bits; f.Format.nBlockAlign = (WORD)(channels * bits / 8);
  f.Format.nAvgBytesPerSec = rate * f.Format.nBlockAlign; f.Format.cbSize = 22; f.Samples.wValidBitsPerSample = (WORD)valid; f.dwChannelMask = mask; f.SubFormat = flt ? KSDATAFORMAT_SUBTYPE_IEEE_FLOAT : KSDATAFORMAT_SUBTYPE_PCM; return f;
}
static IMMDeviceEnumerator *devices() { IMMDeviceEnumerator *e = nullptr; CoCreateInstance(__uuidof(MMDeviceEnumerator), nullptr, CLSCTX_ALL, __uuidof(IMMDeviceEnumerator), (void **)&e); return e; }
static IPolicyConfig *policy() { IPolicyConfig *p = nullptr; CoCreateInstance(POLICY_CLASS, nullptr, CLSCTX_ALL, POLICY_IID, (void **)&p); return p; }

static int list() {
  IMMDeviceEnumerator *e = devices(); if (!e) return fail("Finding sound devices", E_FAIL); std::wstring usual; IMMDevice *d = nullptr; LPWSTR id = nullptr;
  if (SUCCEEDED(e->GetDefaultAudioEndpoint(eRender, eConsole, &d))) { if (SUCCEEDED(d->GetId(&id))) { usual = id; CoTaskMemFree(id); } d->Release(); }
  IMMDeviceCollection *all = nullptr; HRESULT hr = e->EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE, &all); if (FAILED(hr)) return fail("Listing sound devices", hr); UINT n = 0; all->GetCount(&n); IPolicyConfig *p = policy();
  for (UINT i = 0; i < n; i++) {
    if (FAILED(all->Item(i, &d))) continue; if (FAILED(d->GetId(&id))) { d->Release(); continue; } std::string name = "Output"; IPropertyStore *s = nullptr; DWORD speakers = 0;
    if (SUCCEEDED(d->OpenPropertyStore(STGM_READ, &s))) { PROPVARIANT v; PropVariantInit(&v); if (SUCCEEDED(s->GetValue(NAME, &v)) && v.vt == VT_LPWSTR) name = utf8(v.pwszVal); PropVariantClear(&v); if (SUCCEEDED(s->GetValue(SPEAKERS, &v)) && v.vt == VT_UI4) speakers = v.ulVal; PropVariantClear(&v); s->Release(); }
    IAudioClient *c = nullptr; WAVEFORMATEX *mix = nullptr, *dev = nullptr; if (SUCCEEDED(d->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, (void **)&c))) c->GetMixFormat(&mix); if (p) p->GetDeviceFormat(id, 0, &dev); const WAVEFORMATEX *f = dev ? dev : mix;
    printf("{\"id\":%s,\"name\":%s,\"usual\":%s,\"channels\":%d,\"mask\":%lu,\"speakers\":%lu,\"bits\":%d,\"rate\":%lu}\n", json(utf8(id)).c_str(), json(name).c_str(), usual == id ? "true" : "false", mix ? mix->nChannels : 0, mix ? (unsigned long)maskOf(mix) : 0ul, (unsigned long)speakers, f ? f->wBitsPerSample : 0, f ? (unsigned long)f->nSamplesPerSec : 0ul);
    if (mix) CoTaskMemFree(mix); if (dev) CoTaskMemFree(dev); if (c) c->Release(); CoTaskMemFree(id); d->Release();
  } return 0;
}

static std::string programOf(DWORD pid) { std::string name; HANDLE h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, FALSE, pid); if (!h) return name; wchar_t path[1024]; DWORD n = 1024; if (QueryFullProcessImageNameW(h, 0, path, &n)) { const wchar_t *cut = wcsrchr(path, L'\\'); name = utf8(cut ? cut + 1 : path); } CloseHandle(h); return name; }
static int players() {
  IMMDeviceEnumerator *e = devices(); if (!e) return fail("Finding sound devices", E_FAIL); IMMDeviceCollection *all = nullptr; HRESULT hr = e->EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE, &all); if (FAILED(hr)) return fail("Listing sound devices", hr); UINT n = 0; all->GetCount(&n);
  for (UINT i = 0; i < n; i++) {
    IMMDevice *d = nullptr; LPWSTR id = nullptr; if (FAILED(all->Item(i, &d))) continue; IAudioSessionManager2 *m = nullptr; IAudioSessionEnumerator *list = nullptr; int count = 0;
    if (SUCCEEDED(d->GetId(&id)) && SUCCEEDED(d->Activate(__uuidof(IAudioSessionManager2), CLSCTX_ALL, nullptr, (void **)&m)) && SUCCEEDED(m->GetSessionEnumerator(&list))) list->GetCount(&count);
    for (int k = 0; k < count; k++) {
      IAudioSessionControl *c = nullptr; IAudioSessionControl2 *c2 = nullptr; if (FAILED(list->GetSession(k, &c))) continue;
      if (SUCCEEDED(c->QueryInterface(__uuidof(IAudioSessionControl2), (void **)&c2))) { DWORD pid = 0; AudioSessionState state = AudioSessionStateExpired; c2->GetProcessId(&pid); c2->GetState(&state); if (pid && state != AudioSessionStateExpired && c2->IsSystemSoundsSession() != S_OK) { std::string name = programOf(pid); if (!name.empty()) printf("{\"device\":%s,\"name\":%s,\"active\":%s}\n", json(utf8(id)).c_str(), json(name).c_str(), state == AudioSessionStateActive ? "true" : "false"); } c2->Release(); }
      c->Release();
    }
    if (list) list->Release(); if (m) m->Release(); if (id) CoTaskMemFree(id); d->Release();
  } return 0;
}

static void tellSpeakers(IPolicyConfig *p, PCWSTR id, DWORD mask) {      // what games see when they ask which speakers are connected
  PROPVARIANT v; PropVariantInit(&v); v.vt = VT_UI4; v.ulVal = mask; p->SetPropertyValue(id, 0, SPEAKERS, &v); v.ulVal = mask & ~8u; p->SetPropertyValue(id, 0, FULLRANGE, &v);
}
static int setFormat(PCWSTR id, int channels, DWORD mask, int bits, int rate) {
  IPolicyConfig *p = policy(); if (!p) return fail("Opening the Windows sound settings", E_FAIL); HRESULT hr = E_FAIL; const int tries[][2] = {{bits, bits}, {24, 24}, {32, 24}, {32, 32}, {16, 16}};
  for (auto &t : tries) { if (t[0] < 16) continue; WAVEFORMATEXTENSIBLE f = make(channels, mask, t[0], t[1], rate), g = make(channels, mask, 32, 32, rate, true); hr = p->SetDeviceFormat(id, &f.Format, &g.Format); if (SUCCEEDED(hr)) { WAVEFORMATEX *now = nullptr; bool ok = SUCCEEDED(p->GetDeviceFormat(id, 0, &now)) && now && now->nChannels == channels; if (now) CoTaskMemFree(now); if (ok) break; hr = E_FAIL; } }
  if (FAILED(hr)) return fail("This device does not accept that format. Setting it", hr); tellSpeakers(p, id, mask); return 0;
}
static int setDefault(PCWSTR id) { IPolicyConfig *p = policy(); if (!p) return fail("Opening the Windows sound settings", E_FAIL); HRESULT hr = p->SetDefaultEndpoint(id, eConsole); if (SUCCEEDED(hr)) hr = p->SetDefaultEndpoint(id, eMultimedia); return FAILED(hr) ? fail("Changing the Windows output", hr) : 0; }

static int roles() { IMMDeviceEnumerator *e = devices(); if (!e) return fail("Finding sound devices", E_FAIL); printf("["); bool first = true; for (int flow = 0; flow < 2; flow++) for (int role = 0; role < 3; role++) { IMMDevice *d = nullptr; LPWSTR id = nullptr; if (FAILED(e->GetDefaultAudioEndpoint((EDataFlow)flow, (ERole)role, &d))) continue; if (SUCCEEDED(d->GetId(&id))) { printf("%s{\"flow\":%d,\"role\":%d,\"id\":%s}", first ? "" : ",", flow, role, json(utf8(id)).c_str()); first = false; CoTaskMemFree(id); } d->Release(); } printf("]\n"); return 0; }
static int setRole(PCWSTR id, int role) { IPolicyConfig *p = policy(); if (!p) return fail("Opening the Windows sound settings", E_FAIL); HRESULT hr = p->SetDefaultEndpoint(id, (ERole)role); return FAILED(hr) ? fail("Changing the Windows output", hr) : 0; }

static DWORD WINAPI watch(void *) { char b[64]; while (_read(0, b, sizeof b) > 0) {} ExitProcess(0); }
static IAudioClient *client(PCWSTR id, HRESULT &hr) { IMMDeviceEnumerator *e = devices(); IMMDevice *d = nullptr; IAudioClient *c = nullptr; if (!e) { hr = E_FAIL; return nullptr; } hr = e->GetDevice(id, &d); if (SUCCEEDED(hr)) { hr = d->Activate(__uuidof(IAudioClient), CLSCTX_ALL, nullptr, (void **)&c); d->Release(); } return c; }

static IAudioEndpointVolume *knob(PCWSTR id) { IMMDeviceEnumerator *e = devices(); IMMDevice *d = nullptr; IAudioEndpointVolume *v = nullptr; if (e && SUCCEEDED(e->GetDevice(id, &d))) { d->Activate(__uuidof(IAudioEndpointVolume), CLSCTX_ALL, nullptr, (void **)&v); d->Release(); } return v; }
static int setVolume(PCWSTR id, float to) { IAudioEndpointVolume *v = knob(id); if (!v) return fail("Opening the volume", E_FAIL); v->SetMute(FALSE, nullptr); HRESULT hr = v->SetMasterVolumeLevelScalar(to, nullptr); return FAILED(hr) ? fail("Setting the volume", hr) : 0; }

static int capture(PCWSTR id) {
  HRESULT hr; IAudioClient *c = client(id, hr); if (!c) return fail("Opening the device", hr); WAVEFORMATEX *f = nullptr; if (FAILED(hr = c->GetMixFormat(&f))) return fail("Reading its format", hr);
  if (f->wBitsPerSample != 32) return fail("An unusual sound format: reading it", E_FAIL); if (FAILED(hr = c->Initialize(AUDCLNT_SHAREMODE_SHARED, AUDCLNT_STREAMFLAGS_LOOPBACK, 5000000, 0, f, nullptr))) return fail("Listening to the device", hr);
  IAudioCaptureClient *in = nullptr; if (FAILED(hr = c->GetService(__uuidof(IAudioCaptureClient), (void **)&in))) return fail("Listening to the device", hr);
  _setmode(1, _O_BINARY); printf("{\"channels\":%d,\"mask\":%lu,\"rate\":%lu}\n", f->nChannels, (unsigned long)maskOf(f), (unsigned long)f->nSamplesPerSec); fflush(stdout); setvbuf(stdout, nullptr, _IONBF, 0);
  CreateThread(nullptr, 0, watch, nullptr, 0, nullptr); timeBeginPeriod(1); SetThreadPriority(GetCurrentThread(), THREAD_PRIORITY_TIME_CRITICAL); std::vector<char> quiet; IAudioEndpointVolume *v = knob(id); float was = -1; int turn = 0; if (FAILED(hr = c->Start())) return fail("Starting", hr);
  for (;;) {
    if (v && turn++ % 20 == 0) { float level = 0, db = 0; BOOL mute = FALSE; v->GetMute(&mute); if (SUCCEEDED(v->GetMasterVolumeLevelScalar(&level)) && SUCCEEDED(v->GetMasterVolumeLevel(&db))) { float now = mute || level <= 0 ? 0 : std::pow(10.f, std::fmin(0.f, db) / 20); if (now != was) { was = now; char line[48]; int k = snprintf(line, sizeof line, "{\"volume\":%.5f}\n", now); _write(2, line, k); } } }
    UINT32 n = 0; while (SUCCEEDED(hr = in->GetNextPacketSize(&n)) && n) { BYTE *b = nullptr; DWORD flags = 0; if (FAILED(hr = in->GetBuffer(&b, &n, &flags, nullptr, nullptr))) break; size_t size = (size_t)n * f->nBlockAlign; if (flags & AUDCLNT_BUFFERFLAGS_SILENT) { quiet.assign(size, 0); b = (BYTE *)quiet.data(); } for (size_t at = 0; at < size;) { int w = _write(1, b + at, (unsigned)(size - at)); if (w <= 0) return 0; at += w; } in->ReleaseBuffer(n); }
    if (FAILED(hr)) return fail("The device changed. Listening", hr); Sleep(2);
  }
}

static int tone(PCWSTR id) {
  HRESULT hr; IAudioClient *c = client(id, hr); if (!c) return fail("Opening the device", hr); WAVEFORMATEX *f = nullptr; c->GetMixFormat(&f); if (!f || f->wBitsPerSample != 32) return fail("Reading its format", E_FAIL);
  if (FAILED(hr = c->Initialize(AUDCLNT_SHAREMODE_SHARED, 0, 1000000, 0, f, nullptr))) return fail("Playing", hr); IAudioRenderClient *out = nullptr; c->GetService(__uuidof(IAudioRenderClient), (void **)&out); UINT32 room = 0; c->GetBufferSize(&room); if (!out) return fail("Playing", E_FAIL);
  const int ch = f->nChannels, rate = f->nSamplesPerSec, each = rate * 9 / 10; static const int turn[8] = {0, 2, 1, 7, 5, 4, 6, 3}; long at = 0, total = (long)each * ch; unsigned seed = 7; float low = 0; printf("channels %d\n", ch); fflush(stdout); c->Start();
  while (at < total) { UINT32 used = 0; c->GetCurrentPadding(&used); UINT32 n = room - used; if (!n) { Sleep(4); continue; } if ((long)n > total - at) n = (UINT32)(total - at); BYTE *b = nullptr; if (FAILED(out->GetBuffer(n, &b))) break; float *x = (float *)b; memset(b, 0, (size_t)n * f->nBlockAlign);
    for (UINT32 i = 0; i < n; i++, at++) { int k = (int)(at / each), on = ch == 8 ? turn[k] : k; double t = (double)(at % each) / rate, env = t < .7 ? std::fmin(1, t * 60) * std::fmin(1, (.7 - t) * 60) * std::exp(-std::fmod(t, .175) * 14) : 0; seed = seed * 1103515245u + 12345u; float w = (float)((seed >> 16) & 32767) / 16384.f - 1; low += .12f * (w - low); float v = on == 3 && ch > 2 ? (float)std::sin(t * 2 * 3.14159265 * 55) * .5f : (low * 1.2f + w * .12f); x[i * ch + on] = (float)(v * env * .6); }
    out->ReleaseBuffer(n, 0); }
  Sleep(150); c->Stop(); return 0;
}

static int runAs(PCWSTR args) { wchar_t me[MAX_PATH]; GetModuleFileNameW(nullptr, me, MAX_PATH); SHELLEXECUTEINFOW x = {}; x.cbSize = sizeof x; x.fMask = SEE_MASK_NOCLOSEPROCESS | SEE_MASK_NOASYNC; x.lpVerb = L"runas"; x.lpFile = me; x.lpParameters = args; x.nShow = SW_HIDE; if (!ShellExecuteExW(&x) || !x.hProcess) { fprintf(stderr, GetLastError() == ERROR_CANCELLED ? "Windows needs your permission to add the device, and it was not given.\n" : "The device installer did not start.\n"); return 1; } WaitForSingleObject(x.hProcess, 180000); return 0; }
static int install(PCWSTR file) { return runAs((std::wstring(L"install-now \"") + file + L"\"").c_str()); }
// Runs with permission: the device's own installer, then a restart of the Windows sound service, which otherwise doesn't handle the new device properly until the PC restarts.
static bool until(SC_HANDLE s, DWORD state) { SERVICE_STATUS st; for (int i = 0; i < 60; i++) { if (QueryServiceStatus(s, &st) && st.dwCurrentState == state) return true; Sleep(250); } return false; }
static int installNow(PCWSTR file) {
  std::wstring line = std::wstring(L"\"") + file + L"\" -i -h"; STARTUPINFOW si = {}; si.cb = sizeof si; PROCESS_INFORMATION pi = {}; if (!CreateProcessW(nullptr, &line[0], nullptr, nullptr, FALSE, 0, nullptr, nullptr, &si, &pi)) return 1; WaitForSingleObject(pi.hProcess, 120000); Sleep(1500);
  SC_HANDLE m = OpenSCManagerW(nullptr, nullptr, SC_MANAGER_CONNECT), s = m ? OpenServiceW(m, L"audiosrv", SERVICE_STOP | SERVICE_START | SERVICE_QUERY_STATUS) : nullptr; if (!s) return 1; SERVICE_STATUS st; ControlService(s, SERVICE_CONTROL_STOP, &st); until(s, SERVICE_STOPPED); StartServiceW(s, 0, nullptr); return until(s, SERVICE_RUNNING) ? 0 : 1;
}

int main() {
  int n = 0; wchar_t **a = CommandLineToArgvW(GetCommandLineW(), &n); CoInitializeEx(nullptr, COINIT_MULTITHREADED); std::wstring what = n > 1 ? a[1] : L"";
  if (what == L"list") return list(); if (what == L"roles") return roles(); if (what == L"players") return players(); if (n > 3 && what == L"role") return setRole(a[2], _wtoi(a[3])); if (n > 2 && what == L"set71") return setFormat(a[2], 8, MASK71, 24, 48000); if (n > 6 && what == L"format") return setFormat(a[2], _wtoi(a[3]), wcstoul(a[4], nullptr, 10), _wtoi(a[5]), _wtoi(a[6]));
  if (n > 3 && what == L"volume") return setVolume(a[2], (float)_wtof(a[3])); if (n > 2 && what == L"default") return setDefault(a[2]); if (n > 2 && what == L"capture") return capture(a[2]); if (n > 2 && what == L"tone") return tone(a[2]); if (n > 2 && what == L"install") return install(a[2]); if (n > 2 && what == L"install-now") return installNow(a[2]);
  fprintf(stderr, "Unknown request.\n"); return 2;
}
