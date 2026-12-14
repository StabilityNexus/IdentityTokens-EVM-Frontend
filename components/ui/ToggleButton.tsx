"use client";

import React, { useState, useRef, useEffect } from "react";
import { motion, AnimatePresence } from "framer-motion";

function ToggleButton() {
  const [mounted, setMounted] = useState(false);
  const [isDarkMode, setIsDarkMode] = useState<boolean>(false);

  useEffect(() => {
    setTimeout(() => {
      setMounted(true);
      const stored = localStorage.getItem("theme");
      if (stored) {
        setIsDarkMode(stored === "dark");
      } else {
        setIsDarkMode(
          window.matchMedia("(prefers-color-scheme: dark)").matches
        );
      }
    }, 0);
  }, []);

  const [ripples, setRipples] = useState<
    Array<{ id: number; x: number; y: number; isDark: boolean }>
  >([]);

  const rippleIdRef = useRef(0);

  // Sync DOM + localStorage when theme changes
  useEffect(() => {
    if (mounted) {
      document.documentElement.classList.toggle("dark", isDarkMode);
      localStorage.setItem("theme", isDarkMode ? "dark" : "light");
    }
  }, [isDarkMode, mounted]);

  const toggleTheme = (e: React.MouseEvent<HTMLButtonElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();

    const position = {
      x: rect.left + rect.width / 2,
      y: rect.top + rect.height / 2,
    };

    const willBeDark = !isDarkMode;
    setIsDarkMode(willBeDark);

    const newRipple = {
      id: rippleIdRef.current++,
      x: position.x,
      y: position.y,
      isDark: willBeDark,
    };

    setRipples((prev) => [...prev, newRipple]);

    setTimeout(() => {
      setRipples((prev) => prev.filter((ripple) => ripple.id !== newRipple.id));
    }, 1000);
  };

  return (
    <>
      <motion.button
        type="button"
        onClick={toggleTheme}
        className="relative z-50 flex h-9 w-9 items-center justify-center overflow-visible rounded-full border border-gray-300 bg-white transition-all hover:bg-gray-50 md:h-10 md:w-10 dark:border-gray-600 dark:bg-gray-800 dark:hover:bg-gray-700"
        aria-label={isDarkMode ? "Switch to light mode" : "Switch to dark mode"}
        whileHover={{ scale: 1.1 }}
        whileTap={{ scale: 0.8 }}
      >
        <AnimatePresence mode="wait" initial={false}>
          {!mounted ? null : isDarkMode ? (
            <motion.svg
              key="sun"
              className="h-[22px] w-[22px] shrink-0 overflow-visible text-yellow-500"
              fill="none"
              stroke="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
              initial={{ opacity: 0, rotate: -90 }}
              animate={{ opacity: 1, rotate: 0 }}
              exit={{ opacity: 0, rotate: 90 }}
              transition={{ duration: 0.2 }}
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 3v1m0 16v1m9-9h-1M4 12H3m15.364 6.364l-.707-.707M6.343 6.343l-.707-.707m12.728 0l-.707.707M6.343 17.657l-.707.707M16 12a4 4 0 11-8 0 4 4 0 018 0z"
              />
            </motion.svg>
          ) : (
            <motion.svg
              key="moon"
              className="h-[22px] w-[22px] shrink-0 overflow-visible text-gray-700"
              fill="currentColor"
              viewBox="0 0 24 24"
              aria-hidden="true"
              initial={{ opacity: 0, rotate: 90 }}
              animate={{ opacity: 1, rotate: 0 }}
              exit={{ opacity: 0, rotate: -90 }}
              transition={{ duration: 0.2 }}
            >
              {/* Closed crescent, so the moon stays complete at the navbar size. */}
              <path d="M20.7 15.1A8.8 8.8 0 0 1 8.9 3.3 9.2 9.2 0 1 0 20.7 15.1Z" />
            </motion.svg>
          )}
        </AnimatePresence>
      </motion.button>

      <div className="pointer-events-none fixed inset-0 z-40 overflow-hidden">
        <AnimatePresence>
          {ripples.map((ripple) => (
            <motion.div
              key={ripple.id}
              className="absolute rounded-full"
              style={{
                left: ripple.x,
                top: ripple.y,
                background: ripple.isDark
                  ? "radial-gradient(circle, rgba(34,211,238,0.4) 0%, rgba(59,130,246,0.3) 30%, transparent 70%)"
                  : "radial-gradient(circle, rgba(251,191,36,0.4) 0%, rgba(252,211,77,0.3) 30%, transparent 70%)",
              }}
              initial={{
                width: 0,
                height: 0,
                x: "-50%",
                y: "-50%",
                opacity: 1,
              }}
              animate={{
                width: "300vmax",
                height: "300vmax",
                opacity: 0,
              }}
              transition={{ duration: 0.8 }}
            />
          ))}
        </AnimatePresence>
      </div>
    </>
  );
}

export default ToggleButton;
