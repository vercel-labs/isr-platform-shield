"use client";

import type React from "react";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Smile } from "lucide-react";
import { Card } from "@/components/ui/card";
import {
  EmojiPicker,
  EmojiPickerContent,
  EmojiPickerSearch,
  EmojiPickerFooter,
} from "@/components/ui/emoji-picker";

function SubdomainInput({
  value,
  onChange,
  host,
}: {
  value: string;
  onChange: (value: string) => void;
  host?: string;
}) {
  return (
    <div className="space-y-2">
      <Label htmlFor="subdomain">Subdomain</Label>
      <div className="flex items-center">
        <div className="relative flex-1">
          <Input
            id="subdomain"
            name="subdomain"
            placeholder="your-subdomain"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className="w-full rounded-r-none focus:z-10"
            required
          />
        </div>
        <span className="px-3 border border-l-0 border-input rounded-r-md text-muted-foreground min-h-[36px] flex items-center">
          .{host}
        </span>
      </div>
    </div>
  );
}

function IconPicker({
  icon,
  setIcon,
  defaultValue,
}: {
  icon: string;
  setIcon: (icon: string) => void;
  defaultValue?: string;
}) {
  const [isPickerOpen, setIsPickerOpen] = useState(false);

  const handleEmojiSelect = ({ emoji }: { emoji: string }) => {
    setIcon(emoji);
    setIsPickerOpen(false);
  };

  return (
    <div className="space-y-2">
      <Label htmlFor="icon">Icon</Label>
      <div className="flex flex-col gap-2">
        <input type="hidden" name="icon" value={icon} required />
        <div className="flex items-center gap-2">
          <Card className="flex-1 flex flex-row items-center justify-between p-2 border border-input rounded-md">
            <div className="min-w-[40px] min-h-[40px] flex items-center pl-[14px] select-none">
              {icon ? (
                <span className="text-3xl">{icon}</span>
              ) : (
                <span className="text-sm font-normal">No icon selected</span>
              )}
            </div>
            <Popover open={isPickerOpen} onOpenChange={setIsPickerOpen}>
              <PopoverTrigger asChild>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="ml-auto rounded-sm"
                >
                  <Smile className="h-4 w-4 mr-2" />
                  Select Emoji
                </Button>
              </PopoverTrigger>
              <PopoverContent
                className="p-0 w-[256px]"
                align="end"
                sideOffset={5}
              >
                <EmojiPicker
                  className="h-[300px] w-[256px]"
                  defaultValue={defaultValue}
                  onEmojiSelect={handleEmojiSelect}
                >
                  <EmojiPickerSearch />
                  <EmojiPickerContent />
                  <EmojiPickerFooter />
                </EmojiPicker>
              </PopoverContent>
            </Popover>
          </Card>
        </div>
        <p className="text-xs">Select an emoji to represent your subdomain</p>
      </div>
    </div>
  );
}

export function SubdomainForm({ host }: { host?: string }) {
  const [subdomain, setSubdomain] = useState("");
  const [icon, setIcon] = useState("");
  const [error, setError] = useState<string | undefined>();
  const [isPending, setIsPending] = useState(false);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(undefined);
    setIsPending(true);

    try {
      const response = await fetch("/api/subdomains", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subdomain, icon }),
      });

      const data = (await response.json().catch(() => ({}))) as {
        error?: string;
        subdomain?: string;
        url?: string;
      };

      if (!response.ok) {
        setError(data.error ?? "Failed to create subdomain");
        setIsPending(false);
        return;
      }

      if (data.url) {
        const target = new URL(data.url);
        if (
          target.protocol === "https:" &&
          (!host || target.hostname === `${data.subdomain}.${host}`)
        ) {
          window.location.assign(target.toString());
          return;
        }
      }

      setError("Unexpected response while creating subdomain");
      setIsPending(false);
    } catch {
      setError("Failed to create subdomain");
      setIsPending(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <SubdomainInput value={subdomain} onChange={setSubdomain} host={host} />

      <IconPicker icon={icon} setIcon={setIcon} />

      {error && <div className="text-sm text-red-500">{error}</div>}

      <Button type="submit" className="w-full" disabled={isPending || !icon}>
        {isPending ? "Creating..." : "Create Subdomain"}
      </Button>
    </form>
  );
}
