"use client";

import { useRef, useState } from "react";
import { Copy, Download, Share2 } from "lucide-react";
import type { WarningCard } from "@/lib/types";

export function WarningCardView({
  warning,
  verdict,
  onMessage,
}: {
  warning: WarningCard;
  verdict: string;
  onMessage: (message: string) => void;
}) {
  const cardRef = useRef<HTMLDivElement>(null);
  const [working, setWorking] = useState(false);

  const getPng = async () => {
    if (!cardRef.current) throw new Error("Warning Card is not ready.");
    const { toBlob } = await import("html-to-image");
    const blob = await toBlob(cardRef.current, { pixelRatio: 2, backgroundColor: "#fff9f3" });
    if (!blob) throw new Error("Lwazi could not prepare the Warning Card image.");
    return blob;
  };

  const download = (blob: Blob) => {
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "lwazi-warning-card.png";
    link.click();
    URL.revokeObjectURL(url);
  };

  const shareOrDownload = async () => {
    setWorking(true);
    try {
      const blob = await getPng();
      const file = new File([blob], "lwazi-warning-card.png", { type: "image/png" });
      if (navigator.share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], title: "Lwazi Warning Card", text: "Please check this poster before replying." });
      } else {
        download(blob);
        onMessage("Warning Card downloaded. Share it with your group.");
      }
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      onMessage(error instanceof Error ? error.message : "Could not share the Warning Card.");
    } finally {
      setWorking(false);
    }
  };

  const copyText = async () => {
    const text = [
      `Lwazi check: ${verdict}`,
      warning.headline,
      ...warning.red_flags.map((flag) => `- ${flag}`),
      ...warning.do.map((action) => `- ${action}`),
      warning.hotline,
      warning.disclaimer,
    ].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      onMessage("Warning Card text copied.");
    } catch {
      onMessage("Copy is not available here. Select and copy the Warning Card text.");
    }
  };

  return (
    <section className="card">
      <div>
        <p className="eyebrow">Share a safety warning</p>
        <h3>Warning Card</h3>
      </div>
      <div className="warning-card" ref={cardRef}>
        <p className="eyebrow">Lwazi · {warning.date}</p>
        <h3>{warning.headline}</h3>
        {warning.red_flags.map((flag) => <p className="small" key={flag}>⚠ {flag}</p>)}
        <hr className="rule" />
        <p className="small"><strong>What to do:</strong> {warning.do.join(" ")}</p>
        <p className="small"><strong>Contacts:</strong> {warning.hotline}</p>
        <p className="tiny">{warning.disclaimer}</p>
      </div>
      <div className="grid-2">
        <button className="button button-secondary" type="button" disabled={working} onClick={() => void shareOrDownload()}>
          <Share2 size={17} aria-hidden="true" /> {working ? "Preparing…" : "Share to your group"}
        </button>
        <button className="button button-ghost" type="button" onClick={() => void copyText()}>
          <Copy size={17} aria-hidden="true" /> Copy text
        </button>
      </div>
      <button
        className="button button-ghost button-small"
        type="button"
        disabled={working}
        onClick={() => void getPng().then(download).catch((error: unknown) => onMessage(error instanceof Error ? error.message : "Could not download the card."))}
      >
        <Download size={16} aria-hidden="true" /> Download PNG
      </button>
    </section>
  );
}
