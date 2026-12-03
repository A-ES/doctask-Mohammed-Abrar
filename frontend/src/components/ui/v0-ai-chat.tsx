"use client";

import React, { useEffect, useRef, useCallback, useState } from "react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
    ImageIcon,
    FileUp,
    MonitorIcon,
    CircleUserRound,
    ArrowUpIcon,
    Paperclip,
    PlusIcon,
    Square,
} from "lucide-react";

function FigmaIcon({ className = "w-4 h-4" }: { className?: string }) {
    return (
        <svg
            className={className}
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
        >
            <path d="M5 5.5A3.5 3.5 0 0 1 8.5 2H12v7H8.5A3.5 3.5 0 0 1 5 5.5z" />
            <path d="M12 2h3.5a3.5 3.5 0 1 1 0 7H12V2z" />
            <path d="M12 12.5a3.5 3.5 0 1 1 7 0 3.5 3.5 0 1 1-7 0z" />
            <path d="M5 19.5A3.5 3.5 0 0 1 8.5 16H12v3.5a3.5 3.5 0 1 1-7 0z" />
            <path d="M5 12.5A3.5 3.5 0 0 1 8.5 9H12v7H8.5A3.5 3.5 0 0 1 5 12.5z" />
        </svg>
    );
}

export interface UseAutoResizeTextareaProps {
    minHeight: number;
    maxHeight?: number;
}

export function useAutoResizeTextarea({
    minHeight,
    maxHeight,
}: UseAutoResizeTextareaProps) {
    const textareaRef = useRef<HTMLTextAreaElement>(null);

    const adjustHeight = useCallback(
        (reset?: boolean) => {
            const textarea = textareaRef.current;
            if (!textarea) return;

            if (reset) {
                textarea.style.height = `${minHeight}px`;
                return;
            }

            // Temporarily shrink to get the right scrollHeight
            textarea.style.height = `${minHeight}px`;

            // Calculate new height
            const newHeight = Math.max(
                minHeight,
                Math.min(
                    textarea.scrollHeight,
                    maxHeight ?? Number.POSITIVE_INFINITY
                )
            );

            textarea.style.height = `${newHeight}px`;
        },
        [minHeight, maxHeight]
    );

    useEffect(() => {
        // Set initial height
        const textarea = textareaRef.current;
        if (textarea) {
            textarea.style.height = `${minHeight}px`;
        }
    }, [minHeight]);

    // Adjust height on window resize
    useEffect(() => {
        const handleResize = () => adjustHeight();
        window.addEventListener("resize", handleResize);
        return () => window.removeEventListener("resize", handleResize);
    }, [adjustHeight]);

    return { textareaRef, adjustHeight };
}

export interface V0ActionItem {
    icon: React.ReactNode;
    label: string;
    prompt?: string;
    onClick?: () => void;
}

export interface VercelV0ChatProps {
    value?: string;
    onChange?: (value: string) => void;
    onSend?: (text?: string) => void;
    onStop?: () => void;
    isStreaming?: boolean;
    title?: string;
    subtitle?: string;
    placeholder?: string;
    actions?: V0ActionItem[];
    scopeLabel?: string;
    onScopeClick?: () => void;
    onAttachClick?: () => void;
    showTitle?: boolean;
    className?: string;
}

const DEFAULT_ACTIONS: V0ActionItem[] = [
    { icon: <ImageIcon className="w-4 h-4" />, label: "Clone a Screenshot" },
    { icon: <FigmaIcon className="w-4 h-4" />, label: "Import from Figma" },
    { icon: <FileUp className="w-4 h-4" />, label: "Upload a Project" },
    { icon: <MonitorIcon className="w-4 h-4" />, label: "Landing Page" },
    { icon: <CircleUserRound className="w-4 h-4" />, label: "Sign Up Form" },
];

export function VercelV0Chat({
    value: controlledValue,
    onChange: controlledOnChange,
    onSend,
    onStop,
    isStreaming = false,
    title = "What can I help you ship?",
    subtitle,
    placeholder = "Ask v0 a question...",
    actions = DEFAULT_ACTIONS,
    scopeLabel = "Project",
    onScopeClick,
    onAttachClick,
    showTitle = true,
    className,
}: VercelV0ChatProps = {}) {
    const [internalValue, setInternalValue] = useState("");
    const isControlled = controlledValue !== undefined;
    const value = isControlled ? controlledValue : internalValue;

    const { textareaRef, adjustHeight } = useAutoResizeTextarea({
        minHeight: 60,
        maxHeight: 200,
    });

    const handleValueChange = (nextValue: string) => {
        if (!isControlled) {
            setInternalValue(nextValue);
        }
        controlledOnChange?.(nextValue);
    };

    const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
        if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            if (isStreaming && onStop) {
                onStop();
                return;
            }
            if (value.trim()) {
                const textToSend = value;
                if (!isControlled) {
                    setInternalValue("");
                    adjustHeight(true);
                }
                onSend?.(textToSend);
            }
        }
    };

    const handleSendClick = () => {
        if (isStreaming && onStop) {
            onStop();
            return;
        }
        if (value.trim()) {
            const textToSend = value;
            if (!isControlled) {
                setInternalValue("");
                adjustHeight(true);
            }
            onSend?.(textToSend);
        }
    };

    return (
        <div className={cn("flex flex-col items-center w-full max-w-4xl mx-auto p-4 space-y-8", className)}>
            {showTitle && (
                <div className="text-center space-y-2">
                    <h1 className="text-3xl md:text-4xl font-bold text-white tracking-tight">
                        {title}
                    </h1>
                    {subtitle && (
                        <p className="text-xs md:text-sm text-neutral-400 max-w-lg mx-auto">
                            {subtitle}
                        </p>
                    )}
                </div>
            )}

            <div className="w-full">
                <div className="relative bg-neutral-900 rounded-xl border border-neutral-800 shadow-2xl transition-all focus-within:border-neutral-700">
                    <div className="overflow-y-auto">
                        <Textarea
                            ref={textareaRef}
                            value={value}
                            onChange={(e) => {
                                handleValueChange(e.target.value);
                                adjustHeight();
                            }}
                            onKeyDown={handleKeyDown}
                            placeholder={placeholder}
                            disabled={isStreaming}
                            aria-label="Chat input"
                            className={cn(
                                "w-full px-4 py-3",
                                "resize-none",
                                "bg-transparent",
                                "border-none",
                                "text-white text-sm",
                                "focus:outline-none",
                                "focus-visible:ring-0 focus-visible:ring-offset-0",
                                "placeholder:text-neutral-500 placeholder:text-sm",
                                "min-h-[60px]"
                            )}
                            style={{
                                overflow: "hidden",
                            }}
                        />
                    </div>

                    <div className="flex items-center justify-between p-3 border-t border-neutral-800/50">
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={onAttachClick}
                                className="group p-2 hover:bg-neutral-800 rounded-lg transition-colors flex items-center gap-1 cursor-pointer"
                                title="Attach documents or context"
                                aria-label="Attach file"
                            >
                                <Paperclip className="w-4 h-4 text-white" />
                                <span className="text-xs text-zinc-400 hidden group-hover:inline transition-opacity">
                                    Attach
                                </span>
                            </button>
                        </div>
                        <div className="flex items-center gap-2">
                            <button
                                type="button"
                                onClick={onScopeClick}
                                className="px-2 py-1 rounded-lg text-sm text-zinc-400 transition-colors border border-dashed border-zinc-700 hover:border-zinc-600 hover:bg-zinc-800 flex items-center justify-between gap-1 cursor-pointer"
                                title={`Scoped to ${scopeLabel}`}
                            >
                                <PlusIcon className="w-4 h-4" />
                                <span className="truncate max-w-[140px]">{scopeLabel}</span>
                            </button>
                            {isStreaming ? (
                                <button
                                    type="button"
                                    onClick={onStop}
                                    title="Stop generating"
                                    aria-label="Stop generating"
                                    className="px-2 py-1.5 rounded-lg text-sm transition-colors border border-rose-500/40 bg-rose-500/20 text-rose-300 hover:bg-rose-500/30 flex items-center gap-1 cursor-pointer"
                                >
                                    <Square className="w-3.5 h-3.5 fill-rose-300" />
                                    <span className="text-xs font-medium">Stop</span>
                                </button>
                            ) : (
                                <button
                                    type="button"
                                    onClick={handleSendClick}
                                    disabled={!value.trim()}
                                    title="Send message (Enter)"
                                    aria-label="Send message"
                                    className={cn(
                                        "px-1.5 py-1.5 rounded-lg text-sm transition-colors border border-zinc-700 hover:border-zinc-600 hover:bg-zinc-800 flex items-center justify-between gap-1 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40",
                                        value.trim()
                                            ? "bg-white text-black hover:bg-neutral-200"
                                            : "text-zinc-400"
                                    )}
                                >
                                    <ArrowUpIcon
                                        className={cn(
                                            "w-4 h-4",
                                            value.trim()
                                                ? "text-black"
                                                : "text-zinc-400"
                                        )}
                                    />
                                    <span className="sr-only">Send</span>
                                </button>
                            )}
                        </div>
                    </div>
                </div>

                {actions && actions.length > 0 && (
                    <div className="flex items-center justify-center gap-2.5 mt-4 flex-wrap">
                        {actions.map((action, idx) => (
                            <ActionButton
                                key={idx}
                                icon={action.icon}
                                label={action.label}
                                onClick={() => {
                                    if (action.onClick) {
                                        action.onClick();
                                    } else if (action.prompt) {
                                        handleValueChange(action.prompt);
                                    }
                                }}
                            />
                        ))}
                    </div>
                )}
            </div>
        </div>
    );
}

export interface ActionButtonProps {
    icon: React.ReactNode;
    label: string;
    onClick?: () => void;
}

export function ActionButton({ icon, label, onClick }: ActionButtonProps) {
    return (
        <button
            type="button"
            onClick={onClick}
            className="flex items-center gap-2 px-4 py-2 bg-neutral-900 hover:bg-neutral-800 rounded-full border border-neutral-800 text-neutral-400 hover:text-white transition-colors cursor-pointer text-left"
        >
            {icon}
            <span className="text-xs whitespace-nowrap">{label}</span>
        </button>
    );
}

export default VercelV0Chat;
