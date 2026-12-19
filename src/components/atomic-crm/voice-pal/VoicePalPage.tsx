import { useState, useEffect, useRef } from "react";
import { setPageOwnsPlayback } from "./voiceAutoplay";
import { Heart, Copy, Download, Mic } from "lucide-react";
import { VoicePlayerInline } from "./VoicePlayerInline";
import { UnlikeConfirm } from "./UnlikeConfirm";
import { ModelDownloadBanner } from "./ModelDownloadBanner";
import { CanvasCard } from "./CanvasCard";
import { useAutoplay } from "./autoplayStore";
import { subscribeServerEvents } from "@/lib/serverEvents";

type VoiceMessage = {
  id: number;
  message: string;
  voice: string;
  audio_path: string;
  duration_ms: number | null;
  liked: number;
  agent: string | null;
  created_at: string;
};

// Full MyJarvis roster → avatar + brand color. Keys are lowercase; look them up
// via agentMeta() so a capitalized agent_name ("Atlas") still resolves.
const AGENT_META: Record<string, { label: string; avatar: string; color: string }> = {
  jarvis: { label: "Jarvis", avatar: "/avatars/jarvis.jpg", color: "#2563eb" },
  atlas: { label: "Atlas", avatar: "/avatars/atlas.jpg", color: "#ea580c" },
  ben: { label: "Ben", avatar: "/avatars/ben.jpg", color: "#0891b2" },
  nova: { label: "Nova", avatar: "/avatars/nova.jpg", color: "#7c3aed" },
  emma: { label: "Emma", avatar: "/avatars/emma.jpg", color: "#db2777" },
  cleo: { label: "Cleo", avatar: "/avatars/cleo.jpg", color: "#65a30d" },
  kai: { label: "Kai", avatar: "/avatars/kai.jpg", color: "#0ea5e9" },
  dave: { label: "Dave", avatar: "/avatars/dave.jpg", color: "#a16207" },
  leo: { label: "Leo", avatar: "/avatars/leo.jpg", color: "#f59e0b" },
  milo: { label: "Milo", avatar: "/avatars/milo.jpg", color: "#2dd4bf" },
  echo: { label: "Echo", avatar: "/avatars/echo.jpg", color: "#16a34a" },
  remy: { label: "Remy", avatar: "/avatars/remy.jpg", color: "#dc2626" },
  quill: { label: "Quill", avatar: "/avatars/quill.jpg", color: "#8b5cf6" },
  pixel: { label: "Pixel", avatar: "/avatars/pixel.jpg", color: "#ec4899" },
  sol: { label: "Sol", avatar: "/avatars/sol.jpg", color: "#f59e0b" },
  "dex-ds": { label: "Dex-DS", avatar: "/avatars/dex-ds.jpg", color: "#14b8a6" },
  otto: { label: "Otto", avatar: "/avatars/otto.jpg", color: "#334155" },
  hank: { label: "Hank", avatar: "/avatars/hank.jpg", color: "#9a3412" },
  dev1: { label: "Dev1", avatar: "/avatars/dev1.jpg", color: "#4338ca" },
  dev2: { label: "Dev2", avatar: "/avatars/dev2.jpg", color: "#be123c" },
  vera: { label: "Vera", avatar: "/avatars/vera.jpg", color: "#047857" },
  cohen: { label: "Mr Cohen", avatar: "/avatars/cohen.jpg", color: "#0d9488" },
};

function agentMeta(agent: string | null) {
  return agent ? AGENT_META[agent.toLowerCase()] : undefined;
}

// Fallback label for an agent that isn't in AGENT_META yet. Previously an
// unregistered agent rendered with NO avatar AND NO name — a nameless grey
// card — so a newly-added agent looked broken until someone remembered to
// edit the map. Showing the name it sent means the worst case is a generic
// icon, never an anonymous message.
function prettyAgent(agent: string) {
  return agent
    .split(/[-_\s]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join("-");
}

function ExpandableText({ text }: { text: string }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <p
      className={`text-[15px] text-foreground leading-relaxed ${expanded ? "" : "line-clamp-4"} cursor-pointer`}
      onClick={(e) => { e.stopPropagation(); setExpanded(!expanded); }}
    >
      {text}
    </p>
  );
}

export function VoicePalPage() {
  const [messages, setMessages] = useState<VoiceMessage[]>([]);
  const [unlikeId, setUnlikeId] = useState<number | null>(null);
  const [autoPlayId, setAutoPlayId] = useState<number | null>(null);
  // Autoplay lives in a shared store now — the control that flips it is the
  // button in the bottom bar (Layout), which is a different subtree.
  const [autoPlayEnabled] = useAutoplay();
  const latestIdRef = useRef<number>(0);
  // Ref mirror so the SSE fetch closure reads the LIVE toggle, not a stale capture.
  const autoPlayEnabledRef = useRef<boolean>(autoPlayEnabled);
  autoPlayEnabledRef.current = autoPlayEnabled;

  // The player is the single source of truth: when a NEW message arrives we flag
  // it so the inline player auto-plays it (sound + progress bar together).
  const fetchMessages = (isInitial = false) => {
    fetch("http://localhost:3001/api/voice_messages")
      .then((r) => r.json())
      .then((msgs: VoiceMessage[]) => {
        if (msgs.length > 0) {
          if (isInitial) {
            latestIdRef.current = msgs[0].id;
          } else if (msgs[0].id > latestIdRef.current) {
            latestIdRef.current = msgs[0].id;
            if (autoPlayEnabledRef.current) setAutoPlayId(msgs[0].id);
          }
        }
        setMessages(msgs);
      })
      .catch(console.error);
  };

  // While this page is open IT owns playback — the inline player drives the
  // progress bar and the Pal's amplitude. The app-level service stays quiet so
  // nothing plays twice, and takes over the moment this unmounts.
  useEffect(() => {
    setPageOwnsPlayback(true);
    return () => setPageOwnsPlayback(false);
  }, []);

  useEffect(() => {
    fetchMessages(true);
    return subscribeServerEvents((resource) => {
      if (resource === "voice_messages") fetchMessages(false);
    });
  }, []);

  const handleLikeClick = (id: number, isLiked: boolean, e: React.MouseEvent) => {
    e.stopPropagation();
    if (isLiked) {
      setUnlikeId(id);
    } else {
      fetch(`http://localhost:3001/api/voice_messages/${id}/like`, { method: "PATCH" });
    }
  };

  const confirmUnlike = () => {
    if (unlikeId) {
      fetch(`http://localhost:3001/api/voice_messages/${unlikeId}/like`, { method: "PATCH" });
      setUnlikeId(null);
    }
  };

  const formatTime = (dateStr: string) => {
    const d = new Date(dateStr + "Z");
    return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit", hour12: true });
  };

  // Homepage shows only TODAY's feed.
  const today = new Date();
  const todayMessages = messages.filter((msg) => {
    const d = new Date(msg.created_at + "Z");
    return d.toDateString() === today.toDateString();
  });

  return (
    // min-h-full, NOT h-full. A sticky child can only travel inside its
    // containing block, and h-full pinned this box to ONE viewport (933px)
    // while the feed scrolled 41694px — so the pinned Canvas card was dragged
    // off the top after a single screen of scrolling. min-h-full keeps the
    // empty state full-height and lets the box grow with the feed, which is
    // what makes the pin actually hold.
    <div className="relative flex min-h-full flex-col bg-background">
      {/* Model download flow — shows only until the local Kokoro model is present */}
      <ModelDownloadBanner />

      {/* Jarvis's visual channel. Pinned above the agent cards and sticky, so it
          stays put while the feed scrolls underneath. Renders nothing until
          something has been pushed to it. */}
      <CanvasCard />

      {/* Today's voice feed. */}
      <div className="flex-1 px-4 pb-4 space-y-2.5 pt-3">
        {todayMessages.map((msg) => (
          <div
            key={msg.id}
            className="group rounded-xl border border-border bg-card px-4 py-3.5 space-y-2.5 transition-colors hover:border-muted-foreground/30"
          >
            {/* Top row: avatar + name + time + action icons */}
            <div className="flex items-center gap-2">
              {agentMeta(msg.agent) ? (
                <img
                  src={agentMeta(msg.agent)!.avatar}
                  alt={agentMeta(msg.agent)!.label}
                  className="w-6 h-6 rounded-full object-cover shrink-0 ring-1 ring-border"
                />
              ) : (
                <div className="w-6 h-6 rounded-full bg-muted shrink-0 flex items-center justify-center">
                  <Mic className="w-3 h-3 text-muted-foreground" />
                </div>
              )}
              {msg.agent && (
                <span className="text-sm font-medium text-foreground">
                  {agentMeta(msg.agent)?.label ?? prettyAgent(msg.agent)}
                </span>
              )}
              <span className="text-[11px] text-muted-foreground tabular-nums">
                {formatTime(msg.created_at)}
              </span>
              {/* Action buttons */}
              <div className={`flex items-center gap-0.5 ml-auto transition-opacity ${
                msg.liked ? "opacity-100" : "opacity-0 group-hover:opacity-100"
              }`}>
                <button
                  onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(msg.message); }}
                  className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Copy className="w-3.5 h-3.5" />
                </button>
                <a
                  href={`http://localhost:3001${msg.audio_path}`}
                  download
                  onClick={(e) => e.stopPropagation()}
                  className="p-1 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground transition-colors"
                >
                  <Download className="w-3.5 h-3.5" />
                </a>
                <button
                  onClick={(e) => handleLikeClick(msg.id, !!msg.liked, e)}
                  className={`p-1 rounded-md transition-colors ${
                    msg.liked
                      ? "text-red-500 hover:bg-red-500/10"
                      : "text-muted-foreground hover:text-red-400 hover:bg-muted"
                  }`}
                >
                  <Heart className={`w-3.5 h-3.5 ${msg.liked ? "fill-current" : ""}`} />
                </button>
              </div>
            </div>

            {/* Message text */}
            <ExpandableText text={msg.message} />

            {/* Player — single source of truth for sound + progress */}
            <VoicePlayerInline audioUrl={`http://localhost:3001${msg.audio_path}`} autoPlay={msg.id === autoPlayId} />
          </div>
        ))}

        {todayMessages.length === 0 && (
          <div className="text-center py-24">
            <div className="text-4xl mb-3">🎙️</div>
            <p className="text-sm text-muted-foreground">No voice messages yet today</p>
            <p className="text-xs text-muted-foreground mt-1">New messages will appear here</p>
          </div>
        )}
      </div>

      <UnlikeConfirm
        isOpen={unlikeId !== null}
        onConfirm={confirmUnlike}
        onCancel={() => setUnlikeId(null)}
      />
    </div>
  );
}

VoicePalPage.path = "/voice-pal";
