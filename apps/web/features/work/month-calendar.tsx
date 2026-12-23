"use client";

import { addMonths, eachDayOfInterval, endOfMonth, endOfWeek, format, isSameMonth, isToday, startOfMonth, startOfWeek } from "date-fns";
import { ChevronLeft, ChevronRight } from "lucide-react";
import type { ReactNode } from "react";

import { Button } from "@/components/ui/button";

export type CalendarItem = { id: string; date: string; content: ReactNode };

/** The visible range for a month view, Monday-first, as YYYY-MM-DD. */
export function monthRange(month: Date) {
  const start = startOfWeek(startOfMonth(month), { weekStartsOn: 1 });
  const end = endOfWeek(endOfMonth(month), { weekStartsOn: 1 });
  return { start, end, from: format(start, "yyyy-MM-dd"), to: format(end, "yyyy-MM-dd") };
}

/** A month grid; items are placed by their YYYY-MM-DD date. */
export function MonthCalendar({ month, onMonthChange, items, label }: { month: Date; onMonthChange: (month: Date) => void; items: CalendarItem[]; label: string }) {
  const { start, end } = monthRange(month);
  const days = eachDayOfInterval({ start, end });
  const byDay = new Map<string, CalendarItem[]>();
  for (const item of items) byDay.set(item.date.slice(0, 10), [...(byDay.get(item.date.slice(0, 10)) ?? []), item]);

  return (
    <section className="overflow-hidden rounded-xl border border-border/80 bg-card shadow-xs" aria-label={label}>
      <div className="flex items-center justify-between border-b border-border/70 px-4 py-2.5">
        <h3 className="text-[13px] font-semibold text-foreground">{format(month, "MMMM yyyy")}</h3>
        <div className="flex gap-1">
          <Button size="icon" variant="ghost" className="size-8" aria-label="Previous month" onClick={() => onMonthChange(addMonths(month, -1))}><ChevronLeft className="size-4" /></Button>
          <Button size="sm" variant="ghost" className="h-8 text-[11px]" onClick={() => onMonthChange(startOfMonth(new Date()))}>Today</Button>
          <Button size="icon" variant="ghost" className="size-8" aria-label="Next month" onClick={() => onMonthChange(addMonths(month, 1))}><ChevronRight className="size-4" /></Button>
        </div>
      </div>
      <div className="grid grid-cols-7 border-b border-border/70 bg-muted/30 text-center text-[10px] font-semibold uppercase tracking-wide text-muted-foreground">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((day) => <div key={day} className="py-1.5">{day}</div>)}
      </div>
      <div className="grid grid-cols-7">
        {days.map((day) => {
          const key = format(day, "yyyy-MM-dd");
          const dayItems = byDay.get(key) ?? [];
          return (
            <div key={key} className={`min-h-24 border-b border-r border-border/50 p-1.5 ${isSameMonth(day, month) ? "" : "bg-muted/20 text-muted-foreground/60"}`}>
              <div className={`mb-1 text-right text-[10px] ${isToday(day) ? "font-bold text-primary" : ""}`}>{format(day, "d")}</div>
              <div className="space-y-1">
                {dayItems.slice(0, 4).map((item) => <div key={item.id}>{item.content}</div>)}
                {dayItems.length > 4 && <p className="text-[10px] text-muted-foreground">+{dayItems.length - 4} more</p>}
              </div>
            </div>
          );
        })}
      </div>
    </section>
  );
}
