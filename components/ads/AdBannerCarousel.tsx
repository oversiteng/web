"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";

export interface AdSlideItem {
  id?: string;
  title: string;
  subtitle?: string | null;
  badgeText?: string | null;
  sponsorName?: string | null;
  imageUrl: string;
  ctaLabel?: string | null;
  ctaUrl?: string | null;
}

interface AdBannerCarouselProps {
  audience: "USER" | "AGENT";
  placement?: "DASHBOARD_HERO" | "DASHBOARD_INLINE" | "TASKS_BANNER";
  fallbackSlides?: AdSlideItem[];
  heightClassName?: string;
  className?: string;
}

export function AdBannerCarousel({
  audience,
  placement = "DASHBOARD_HERO",
  fallbackSlides = [],
  heightClassName = "h-[180px] sm:h-[220px] md:h-[240px]",
  className = "",
}: AdBannerCarouselProps) {
  const [slides, setSlides] = useState<AdSlideItem[]>(fallbackSlides);
  const [currentSlide, setCurrentSlide] = useState(0);
  const trackedImpressions = useRef<Set<string>>(new Set());

  useEffect(() => {
    let active = true;
    async function loadAds() {
      try {
        const res = await fetch(
          `/api/v1/ads?audience=${encodeURIComponent(audience)}&placement=${encodeURIComponent(placement)}`
        );
        const json = await res.json();
        if (active && json.success && Array.isArray(json.data) && json.data.length > 0) {
          setSlides(json.data);
          setCurrentSlide(0);
        }
      } catch {
        // Keep fallback slides on network error
      }
    }
    loadAds();
    return () => {
      active = false;
    };
  }, [audience, placement]);

  // Auto-advance carousel every 5.5s
  useEffect(() => {
    if (slides.length <= 1) return;
    const timer = setInterval(() => {
      setCurrentSlide((prev) => (prev + 1) % slides.length);
    }, 5500);
    return () => clearInterval(timer);
  }, [slides.length]);

  // Track impression once per live campaign per mount
  useEffect(() => {
    const activeSlide = slides[currentSlide];
    if (!activeSlide?.id) return;
    if (trackedImpressions.current.has(activeSlide.id)) return;
    trackedImpressions.current.add(activeSlide.id);

    fetch(`/api/v1/ads/${activeSlide.id}/track`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "IMPRESSION" }),
    }).catch(() => {});
  }, [currentSlide, slides]);

  if (slides.length === 0) return null;

  const activeSlide = slides[currentSlide] || slides[0];

  const handleClickTrack = (id?: string) => {
    if (!id) return;
    fetch(`/api/v1/ads/${id}/track`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ event: "CLICK" }),
    }).catch(() => {});
  };

  const renderCta = (slide: AdSlideItem) => {
    if (!slide.ctaUrl) return null;
    const isExternal =
      slide.ctaUrl.startsWith("http://") || slide.ctaUrl.startsWith("https://");
    const btnClasses =
      "mt-2.5 inline-flex items-center gap-1 px-3 py-1.5 rounded-full bg-white/95 hover:bg-white text-zinc-900 text-[11px] font-bold shadow-xs transition-transform active:scale-95 w-fit";

    if (isExternal) {
      return (
        <a
          href={slide.ctaUrl}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => handleClickTrack(slide.id)}
          className={btnClasses}
        >
          <span>{slide.ctaLabel || "Learn More"}</span>
          <ArrowUpRight className="w-3 h-3" />
        </a>
      );
    }

    return (
      <Link
        href={slide.ctaUrl}
        onClick={() => handleClickTrack(slide.id)}
        className={btnClasses}
      >
        <span>{slide.ctaLabel || "Explore"}</span>
        <ArrowUpRight className="w-3 h-3" />
      </Link>
    );
  };

  return (
    <div
      className={`relative w-full ${heightClassName} rounded-[20px] sm:rounded-[28px] overflow-hidden shadow-xs group bg-zinc-900 ${className}`}
    >
      {slides.map((slide, idx) => (
        <img
          key={slide.id || `${slide.imageUrl}-${idx}`}
          src={slide.imageUrl}
          alt={slide.title}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-700 ${
            idx === currentSlide ? "opacity-100" : "opacity-0 pointer-events-none"
          }`}
        />
      ))}

      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/30 to-transparent flex flex-col justify-end p-4 sm:p-6">
        <div className="flex items-center gap-2 mb-1.5">
          <span className="px-2.5 py-0.5 bg-[var(--primary)] text-white text-[10px] font-bold uppercase tracking-wider rounded-full w-fit">
            {activeSlide.badgeText || "Featured"}
          </span>
          {activeSlide.sponsorName && (
            <span className="text-[10px] font-medium text-white/75">
              by {activeSlide.sponsorName}
            </span>
          )}
        </div>
        <h3 className="text-white font-bold text-base sm:text-xl leading-snug line-clamp-2">
          {activeSlide.title}
        </h3>
        {activeSlide.subtitle && (
          <p className="text-white/80 text-xs sm:text-[13px] mt-1 line-clamp-1 max-w-lg">
            {activeSlide.subtitle}
          </p>
        )}
        {renderCta(activeSlide)}
      </div>

      {/* Pagination Dots */}
      {slides.length > 1 && (
        <div className="absolute bottom-3.5 right-4 sm:bottom-4 sm:right-5 flex gap-1.5 z-10">
          {slides.map((slide, idx) => (
            <button
              key={slide.id || idx}
              type="button"
              onClick={() => setCurrentSlide(idx)}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                idx === currentSlide
                  ? "w-5 bg-[var(--primary)]"
                  : "w-1.5 bg-white/50 hover:bg-white/80"
              }`}
              aria-label={`Slide ${idx + 1}`}
            />
          ))}
        </div>
      )}
    </div>
  );
}
