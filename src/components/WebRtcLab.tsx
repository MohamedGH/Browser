import React, { useState } from 'react';
import {
  ChevronRight,
  ChevronLeft,
  RotateCcw,
  Radio,
  Shield,
  Send,
  Network
} from 'lucide-react';

type NatTopology = 'lan' | 'cone' | 'symmetric';

interface RtcStep {
  title: string;
  phase: string;
  detail: string;
  sdpPreview: string;
  activePath: 'signaling' | 'stun' | 'turn' | 'p2p';
}

const RTC_STEPS: RtcStep[] = [
  {
    title: '1. Initialize RTCPeerConnection & Media / DataChannel',
    phase: 'Setup (Local)',
    detail:
      'Peer A creates an RTCPeerConnection configured with iceServers (STUN/TURN) and attaches an SCTP DataChannel or MediaStreamTrack before generating an Offer.',
    sdpPreview: `const pc = new RTCPeerConnection({\n  iceServers: [{ urls: "stun:stun.l.google.com:19302" }]\n});\nconst dc = pc.createDataChannel("telemetry", { ordered: false, maxRetransmits: 0 });`,
    activePath: 'signaling'
  },
  {
    title: '2. SDP Offer / Answer Negotiation (via Signaling Server)',
    phase: 'Signaling (Out-of-Band)',
    detail:
      'WebRTC does NOT define signaling! Your app sends the Session Description Protocol (SDP) Offer over WebSocket/HTTP to Peer B. SDP declares codecs, DTLS fingerprints, ICE credentials, and media/SCTP ports.',
    sdpPreview: `v=0\nm=application 9 UDP/DTLS/SCTP webrtc-datachannel\na=ice-ufrag:9f3k\na=fingerprint:sha-256 4A:8E:12:...\na=setup:actpass\na=sctp-port:5000`,
    activePath: 'signaling'
  },
  {
    title: '3. Trickle ICE Candidate Gathering (Host / STUN / TURN)',
    phase: 'ICE Gathering',
    detail:
      'Once setLocalDescription() is called, the ICE agent gathers local IP candidates (host), queries STUN for public NAT-mapped IP:port (srflx), and optionally allocates a TURN relay socket (relay).',
    sdpPreview: `candidate:1 1 UDP 2122260223 192.168.1.42 54321 typ host\ncandidate:2 1 UDP 1686052607 203.0.113.88 61104 typ srflx raddr 192.168.1.42\ncandidate:3 1 UDP 41885439 198.51.100.12 3478 typ relay`,
    activePath: 'stun'
  },
  {
    title: '4. ICE Connectivity Checks & Candidate Pair Nomination',
    phase: 'NAT Hole-Punching',
    detail:
      'Both peers send prioritized STUN Binding requests across candidate pairs simultaneously to punch holes in NAT firewalls. The highest-priority working pair is nominated.',
    sdpPreview: `Pair 1 (host  <-> host):  Checking...\nPair 2 (srflx <-> srflx): STUN Binding 200 OK (RTT 24ms) -> NOMINATED\nPair 3 (relay <-> relay): Standby fallback`,
    activePath: 'stun'
  },
  {
    title: '5. DTLS Key Exchange -> Encrypted SRTP / SCTP P2P Flow',
    phase: 'Connected (P2P)',
    detail:
      'Over the nominated UDP path, peers perform a DTLS handshake verified against the SDP SHA-256 fingerprint, deriving symmetric keys for SRTP (audio/video) and SCTP (DataChannel) with zero server hop.',
    sdpPreview: `pc.iceConnectionState === "connected"\ndc.readyState === "open"\n// Packets flow end-to-end encrypted via DTLS + SCTP/SRTP`,
    activePath: 'p2p'
  }
];

export const WebRtcLab: React.FC = () => {
  const [stepIdx, setStepIdx] = useState<number>(0);
  const [topology, setTopology] = useState<NatTopology>('cone');
  const [channelMode, setChannelMode] = useState<'reliable' | 'unreliable'>('unreliable');
  const [packetLog, setPacketLog] = useState<string[]>([]);

  const step = RTC_STEPS[stepIdx];

  const effectivePath =
    stepIdx >= 3 && topology === 'symmetric' ? 'turn' : step.activePath;

  const candidateOutcome =
    topology === 'lan'
      ? { type: 'host <-> host', rtt: '2 ms', path: 'Direct LAN UDP (No STUN/TURN)' }
      : topology === 'cone'
      ? { type: 'srflx <-> srflx', rtt: '24 ms', path: 'Direct P2P via STUN NAT Hole-Punch' }
      : { type: 'relay <-> relay', rtt: '68 ms', path: 'Relayed via TURN Server (Symmetric NAT)' };

  const sendTestPacket = () => {
    const seq = packetLog.length + 1;
    const msg =
      channelMode === 'unreliable'
        ? `SCTP #${seq} [unordered · maxRetransmits=0] -> ${candidateOutcome.rtt} (${candidateOutcome.type})`
        : `SCTP #${seq} [ordered · reliable TCP-like] -> ${candidateOutcome.rtt} (${candidateOutcome.type})`;
    setPacketLog((prev) => [msg, ...prev].slice(0, 5));
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4">
        <div>
          <p className="text-xs font-medium text-slate-500">
            Signaling · SDP Offer/Answer · ICE / STUN / TURN · DTLS &amp; SCTP DataChannel
          </p>
          <h1 className="font-display text-2xl md:text-3xl font-bold text-slate-900 mt-1 text-balance">
            WebRTC Peer-to-Peer Architecture &amp; NAT Traversal
          </h1>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg self-start overflow-x-auto">
          {(
            [
              { id: 'lan', label: 'Same LAN (Host)' },
              { id: 'cone', label: 'Cone NAT (STUN)' },
              { id: 'symmetric', label: 'Symmetric NAT (TURN)' }
            ] as const
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTopology(t.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                topology === t.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {/* Main Split */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Visual Topology & Packet Canvas */}
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
          <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
            <div>
              <div className="text-xs font-medium text-slate-500">
                Active State: {step.phase}
              </div>
              <div className="font-display text-lg font-bold text-slate-900 mt-0.5">
                {candidateOutcome.path}
              </div>
            </div>
            <div className="font-mono text-xs text-slate-600 tabular-nums">
              Est. RTT: <strong className="text-slate-900">{candidateOutcome.rtt}</strong>
            </div>
          </div>

          {/* Interactive SVG Network Diagram */}
          <div className="blueprint-grid border border-slate-200 rounded-xl p-5">
            <div className="grid grid-cols-3 gap-4 items-center text-center">
              {/* Signaling Server */}
              <div
                className={`p-3 rounded-lg border bg-white transition-all ${
                  effectivePath === 'signaling'
                    ? 'border-indigo-500 ring-2 ring-indigo-100'
                    : 'border-slate-200 opacity-75'
                }`}
              >
                <div className="text-xs font-bold text-indigo-900">Signaling Server</div>
                <div className="font-mono text-[10px] text-slate-500 mt-0.5">
                  WSS / HTTP (SDP + ICE)
                </div>
              </div>

              {/* STUN Server */}
              <div
                className={`p-3 rounded-lg border bg-white transition-all ${
                  effectivePath === 'stun'
                    ? 'border-sky-500 ring-2 ring-sky-100'
                    : 'border-slate-200 opacity-75'
                }`}
              >
                <div className="text-xs font-bold text-sky-900">STUN Server</div>
                <div className="font-mono text-[10px] text-slate-500 mt-0.5">
                  Reflects Public IP:Port
                </div>
              </div>

              {/* TURN Server */}
              <div
                className={`p-3 rounded-lg border bg-white transition-all ${
                  effectivePath === 'turn'
                    ? 'border-amber-500 ring-2 ring-amber-100'
                    : 'border-slate-200 opacity-75'
                }`}
              >
                <div className="text-xs font-bold text-amber-900">TURN Relay</div>
                <div className="font-mono text-[10px] text-slate-500 mt-0.5">
                  Media/Data Fallback
                </div>
              </div>
            </div>

            {/* Peers Row */}
            <div className="grid grid-cols-11 gap-2 items-center mt-8">
              <div className="col-span-4 p-4 rounded-xl border border-slate-300 bg-white text-left">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Radio className="w-4 h-4 text-sky-600" />
                  <span>Peer A (Caller)</span>
                </div>
                <div className="font-mono text-[11px] text-slate-600 mt-1.5 space-y-0.5">
                  <div>Local: 192.168.1.42</div>
                  <div>
                    NAT:{' '}
                    {topology === 'lan'
                      ? 'None'
                      : topology === 'cone'
                      ? 'Cone (203.0.113.88)'
                      : 'Symmetric (Blocked)'}
                  </div>
                </div>
              </div>

              <div className="col-span-3 flex flex-col items-center justify-center text-center">
                <div
                  className={`w-full h-1 rounded-full ${
                    stepIdx === 4
                      ? effectivePath === 'turn'
                        ? 'bg-amber-500'
                        : 'bg-emerald-500'
                      : 'bg-slate-300'
                  }`}
                />
                <span className="font-mono text-[10px] font-semibold text-slate-700 mt-1.5">
                  {stepIdx === 4
                    ? effectivePath === 'turn'
                      ? 'TURN DTLS/SCTP'
                      : 'Direct DTLS/SCTP'
                    : step.phase}
                </span>
              </div>

              <div className="col-span-4 p-4 rounded-xl border border-slate-300 bg-white text-left">
                <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                  <Network className="w-4 h-4 text-emerald-600" />
                  <span>Peer B (Callee)</span>
                </div>
                <div className="font-mono text-[11px] text-slate-600 mt-1.5 space-y-0.5">
                  <div>Local: 10.0.4.19</div>
                  <div>
                    NAT:{' '}
                    {topology === 'lan'
                      ? 'None'
                      : topology === 'cone'
                      ? 'Cone (198.51.100.44)'
                      : 'Symmetric (Blocked)'}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* SDP / Candidate Wire Inspector */}
          <div className="space-y-2">
            <div className="text-xs font-semibold text-slate-700">
              Wire / API Payload Inspector
            </div>
            <pre className="p-4 rounded-lg bg-slate-900 text-slate-100 font-mono text-xs overflow-x-auto leading-relaxed">
              <code>{step.sdpPreview}</code>
            </pre>
          </div>
        </div>

        {/* Right Controls & DataChannel Test */}
        <div className="lg:col-span-5 lg:sticky lg:top-20 space-y-4">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 flex items-center justify-between">
              <span className="font-mono text-xs font-semibold text-slate-700 tabular-nums">
                Handshake Step {stepIdx + 1} / {RTC_STEPS.length}
              </span>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  disabled={stepIdx === 0}
                  onClick={() => setStepIdx((s) => Math.max(0, s - 1))}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                  aria-label="Previous Step"
                >
                  <ChevronLeft className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  disabled={stepIdx >= RTC_STEPS.length - 1}
                  onClick={() =>
                    setStepIdx((s) => Math.min(RTC_STEPS.length - 1, s + 1))
                  }
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800 disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed"
                >
                  <span>Next</span>
                  <ChevronRight className="w-3.5 h-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setStepIdx(0);
                    setPacketLog([]);
                  }}
                  className="p-1.5 rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-100 cursor-pointer"
                  aria-label="Reset Handshake"
                >
                  <RotateCcw className="w-4 h-4" />
                </button>
              </div>
            </div>

            <div className="p-5 space-y-2.5">
              <h2 className="font-display text-base font-bold text-slate-900">
                {step.title}
              </h2>
              <p className="text-xs text-slate-600 leading-relaxed">{step.detail}</p>
            </div>
          </div>

          {/* SCTP DataChannel Simulator */}
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 text-sm font-bold text-slate-900">
                <Shield className="w-4 h-4 text-emerald-600" />
                <span>SCTP DataChannel Transport</span>
              </div>
              <span className="font-mono text-[11px] text-slate-500">
                {stepIdx === 4 ? 'Channel Open' : 'Advance to Step 5'}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
              <button
                type="button"
                onClick={() => setChannelMode('unreliable')}
                className={`py-1.5 px-2 text-xs font-semibold rounded-md cursor-pointer ${
                  channelMode === 'unreliable'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Unordered / UDP-like
              </button>
              <button
                type="button"
                onClick={() => setChannelMode('reliable')}
                className={`py-1.5 px-2 text-xs font-semibold rounded-md cursor-pointer ${
                  channelMode === 'reliable'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600'
                }`}
              >
                Ordered / Reliable
              </button>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              {channelMode === 'unreliable'
                ? 'Ideal for multiplayer game state & audio: avoids Head-of-Line (HoL) blocking by skipping lost packet retransmissions.'
                : 'Ideal for file transfer & chat: guarantees in-order delivery and automatic retransmission over SCTP.'}
            </p>

            <button
              type="button"
              onClick={() => {
                if (stepIdx < 4) setStepIdx(4);
                sendTestPacket();
              }}
              className="w-full inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg bg-sky-600 text-white text-xs font-semibold hover:bg-sky-700 cursor-pointer"
            >
              <Send className="w-3.5 h-3.5" />
              <span>Send Encrypted SCTP Packet</span>
            </button>

            <div className="bg-slate-950 rounded-lg p-3 font-mono text-[11px] min-h-[72px] space-y-1">
              {packetLog.length === 0 ? (
                <span className="text-slate-500">No DataChannel packets transmitted yet.</span>
              ) : (
                packetLog.map((p, i) => (
                  <div key={i} className="text-emerald-300">
                    {p}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};
