"use client";

import { CalendarDays, Check, ChevronLeft, ChevronRight, GripVertical, Plus, ShoppingBasket, StickyNote, SkipForward, Trash2, Undo2 } from "lucide-react";
import { useRef, useState, type CSSProperties, type KeyboardEvent, type PointerEvent } from "react";
import { choresForDate, completionFor, formatWeekTitle, parseLocalDate, weekDays } from "@/lib/date";
import { moveItem } from "@/lib/order";
import { normalizeShoppingItems } from "@/lib/shopping";
import { categoryMeta } from "@/lib/store";
import type { Chore, NakiliStore } from "@/lib/types";
import { format } from "date-fns";
import { he } from "date-fns/locale";
import { HouseholdCalendar, dayCalendarEvents, useHouseholdCalendar } from "@/components/household-calendar";
import { calendarColor, calendarColorLabels, weeklyCalendarColorCounts } from "@/lib/calendar-colors";

const SHOPPING_PREVIEW = 5;

export function WeekView({
  store,
  weekDate,
  selectedDate,
  calendarEnabled,
  onSelectDate,
  onShift,
  onAdd,
  onEdit,
  onDelete,
  onToggle,
  onSkip,
  onReorder,
  onToggleShoppingItem,
}: {
  store: NakiliStore;
  weekDate: Date;
  selectedDate: string;
  calendarEnabled: boolean;
  onSelectDate: (date: string) => void;
  onShift: (amount: number) => void;
  onAdd: (date: string) => void;
  onEdit: (chore: Chore) => void;
  onDelete: (chore: Chore) => void;
  onToggle: (chore: Chore, date: string) => void;
  onSkip: (chore: Chore, date: string) => void;
  /** Receives the day's task ids in their new order (top = highest priority). */
  onReorder: (ids: string[]) => void;
  onToggleShoppingItem: (chore: Chore, index: number) => void;
}) {
  const [openNotes, setOpenNotes] = useState<string[]>([]);
  const toggleNote = (id: string) =>
    setOpenNotes((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  const listRef = useRef<HTMLUListElement>(null);
  const dragRef = useRef<{ startY: number; rects: Array<{ top: number; height: number }>; from: number } | null>(null);
  const [drag, setDrag] = useState<{ from: number; to: number; offset: number; span: number } | null>(null);
  const latestDrag = useRef(drag);
  const days = weekDays(weekDate, store.household);
  const calendar = useHouseholdCalendar({
    enabled: calendarEnabled,
    householdId: store.household.id,
    memberId: store.currentMemberId,
    weekStart: days[0].date,
  });
  const eventsByDay = days.map(({ date }) =>
    dayCalendarEvents(calendar, date, store.household.timezone, store.members));
  const weeklyCounts = weeklyCalendarColorCounts(eventsByDay);
  const isCurrentWeek = days.some((day) => day.isToday);
  const selected = days.find((day) => day.date === selectedDate) ?? days[0];
  const dayChores = choresForDate(store.chores, selected.date);
  const statusOf = (chore: Chore, date: string) => completionFor(store.completions, chore.id, date)?.status;
  const doneCount = dayChores.filter((chore) => statusOf(chore, selected.date) === "completed").length;
  const openCount = dayChores.filter((chore) => !statusOf(chore, selected.date)).length;
  const me = store.members.find((member) => member.id === store.currentMemberId) ?? store.members[0];
  const countable = dayChores.length - dayChores.filter((chore) => statusOf(chore, selected.date) === "skipped").length;
  const progress = countable ? Math.round((doneCount / countable) * 100) : 0;

  const ids = dayChores.map((chore) => chore.id);

  const startDrag = (event: PointerEvent<HTMLButtonElement>, from: number) => {
    if (event.button !== 0 || !listRef.current) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const rects = Array.from(listRef.current.children).map((element) => {
      const box = element.getBoundingClientRect();
      return { top: box.top + window.scrollY, height: box.height };
    });
    const gap = rects.length > 1 ? Math.max(0, rects[1].top - (rects[0].top + rects[0].height)) : 10;
    dragRef.current = { startY: event.clientY + window.scrollY, rects, from };
    latestDrag.current = { from, to: from, offset: 0, span: rects[from].height + gap };
    setDrag(latestDrag.current);
  };

  const moveDrag = (event: PointerEvent<HTMLButtonElement>) => {
    const current = dragRef.current;
    if (!current) return;
    if (event.clientY < 70) window.scrollBy(0, -14);
    else if (event.clientY > window.innerHeight - 70) window.scrollBy(0, 14);
    const offset = event.clientY + window.scrollY - current.startY;
    const dragged = current.rects[current.from];
    // The leading edge of the dragged card swaps places once it passes the middle of a neighbour.
    const top = dragged.top + offset;
    const bottom = top + dragged.height;
    const middle = (index: number) => current.rects[index].top + current.rects[index].height / 2;
    let to = current.from;
    while (to > 0 && top < middle(to - 1)) to -= 1;
    while (to < current.rects.length - 1 && bottom > middle(to + 1)) to += 1;
    if (!latestDrag.current) return;
    latestDrag.current = { ...latestDrag.current, offset, to };
    setDrag(latestDrag.current);
  };

  const endDrag = (commit: boolean) => {
    const current = dragRef.current;
    const state = latestDrag.current;
    dragRef.current = null;
    latestDrag.current = null;
    setDrag(null);
    if (commit && current && state && state.to !== state.from) onReorder(moveItem(ids, state.from, state.to));
  };

  const keyReorder = (event: KeyboardEvent<HTMLButtonElement>, index: number) => {
    const target = event.key === "ArrowUp" ? index - 1 : event.key === "ArrowDown" ? index + 1 : null;
    if (target === null || target < 0 || target >= ids.length) return;
    event.preventDefault();
    onReorder(moveItem(ids, index, target));
  };

  const dragStyle = (index: number): CSSProperties | undefined => {
    if (!drag) return undefined;
    if (index === drag.from) {
      return { transform: `translateY(${drag.offset}px) scale(1.02)`, transition: "none", zIndex: 5, position: "relative" };
    }
    if (drag.from < drag.to && index > drag.from && index <= drag.to) return { transform: `translateY(${-drag.span}px)` };
    if (drag.from > drag.to && index >= drag.to && index < drag.from) return { transform: `translateY(${drag.span}px)` };
    return undefined;
  };

  return (
    <>
      <section className={`greeting${weeklyCounts.length ? " greeting-with-calendars" : ""}`}>
        <div className="greeting-copy">
          <h1>שלום{me ? `, ${me.nickname}` : ""}</h1>
          <p className="muted">
            {selected.isToday
              ? openCount
                ? `נשארו ${openCount} משימות להיום`
                : dayChores.length ? "סיימתם הכול להיום. כל הכבוד! ✨" : "היום פנוי ממשימות"
              : format(parseLocalDate(selected.date), "EEEE, d בMMMM", { locale: he })}
          </p>
        </div>
        {weeklyCounts.length > 0 && (
          <div className="weekly-calendar-summary" role="group" aria-label="אירועים ביומן בשבוע המוצג">
            <span className="weekly-calendar-caption" aria-hidden="true">ביומן השבוע</span>
            <ul className="weekly-calendar-badges">
              {weeklyCounts.map(({ color, count }) => (
                <li className="weekly-calendar-badge" data-calendar-color={color} key={color}>
                  <CalendarDays size={14} strokeWidth={2.25} aria-hidden="true" />
                  <span className="sr-only">{calendarColorLabels[color]}: </span>
                  <span>{count}</span>
                </li>
              ))}
            </ul>
          </div>
        )}
        <div className="ring" style={{ "--progress": `${progress}%` } as CSSProperties} aria-label={`${progress}% הושלמו`}>
          <span>{doneCount}/{countable}</span>
        </div>
      </section>

      <section className="week-nav" aria-label="ניווט בין שבועות">
        <button className="icon-button" onClick={() => onShift(-1)} aria-label="שבוע קודם">
          <ChevronRight size={20} />
        </button>
        <div className="week-title">
          <strong>{formatWeekTitle(days)}</strong>
          {!isCurrentWeek && <button className="text-button" onClick={() => onShift(0)}>חזרה להיום</button>}
        </div>
        <button className="icon-button" onClick={() => onShift(1)} aria-label="שבוע הבא">
          <ChevronLeft size={20} />
        </button>
      </section>

      <nav className="day-strip" aria-label="ימי השבוע">
        {days.map((day, index) => {
          const chores = choresForDate(store.chores, day.date);
          const open = chores.filter((chore) => !statusOf(chore, day.date)).length;
          const allDone = chores.length > 0 && open === 0;
          const events = eventsByDay[index];
          const busy = events.length;
          const colors = calendarColor.options.filter((color) => events.some((event) => event.color === color));
          const colorBreakdown = colors.map((color) =>
            `${calendarColorLabels[color]}: ${events.filter((event) => event.color === color).length}`).join(", ");
          return (
            <button
              key={day.date}
              className={`day-chip ${day.date === selected.date ? "selected" : ""} ${day.isToday ? "today" : ""}`}
              onClick={() => onSelectDate(day.date)}
              aria-pressed={day.date === selected.date}
              aria-label={`${day.label} ${day.dayNumber}, ${chores.length} משימות${busy ? `, ${busy} ביומן` : ""}${colorBreakdown ? ` (${colorBreakdown})` : ""}`}
            >
              {busy > 0 && (
                <span className="day-chip-calendar" data-calendar-color={colors.length === 1 && events.every((event) => event.color) ? colors[0] : undefined} aria-hidden="true">
                  <CalendarDays size={9} strokeWidth={3} />{busy}
                </span>
              )}
              <span className="day-chip-label">{day.shortLabel}</span>
              <span className="day-chip-number">{day.dayNumber}</span>
              <span className={`day-chip-dot ${allDone ? "done" : open ? "open" : ""}`}>
                {allDone ? <Check size={10} strokeWidth={3.5} /> : open || ""}
              </span>
              {calendarEnabled && (
                <span className="day-chip-calendar-colors" aria-hidden="true">
                  {colors.map((color) => <span className="calendar-color-dot" data-calendar-color={color} key={color} />)}
                </span>
              )}
            </button>
          );
        })}
      </nav>

      <section className="day-panel" aria-labelledby="day-title">
        <header className="day-panel-head">
          <h2 id="day-title">
            {selected.isToday ? "היום" : `יום ${selected.label}`}
            <small>{format(parseLocalDate(selected.date), "d בMMMM", { locale: he })}</small>
          </h2>
          {dayChores.length > 0 && <span className="muted small">{doneCount} מתוך {dayChores.length} בוצעו</span>}
        </header>

        {calendarEnabled && (
          <HouseholdCalendar
            week={calendar}
            day={selected.date}
            timezone={store.household.timezone}
            members={store.members}
          />
        )}

        {dayChores.length ? (
          <ul className={`task-list${drag ? " dragging" : ""}`} ref={listRef}>
            {dayChores.map((chore, index) => {
              const status = statusOf(chore, selected.date);
              const assignee = store.members.find((member) => member.id === chore.assignedMemberId);
              const note = chore.description.trim();
              const noteOpen = openNotes.includes(chore.id);
              const shopItems = chore.category === "shopping"
                ? normalizeShoppingItems(chore.shoppingItems, chore.description)
                : [];
              const shopOpen = noteOpen;
              const shopVisible = shopOpen ? shopItems : shopItems.slice(0, SHOPPING_PREVIEW);
              const meta = [categoryMeta(chore.category).label, assignee?.nickname]
                .filter(Boolean)
                .join(" · ");
              return (
                <li
                  key={chore.id}
                  className={`task ${status ?? ""}${drag?.from === index ? " lifted" : ""}`}
                  style={{ "--task-color": chore.color, ...dragStyle(index) } as CSSProperties}
                >
                  <button
                    className="task-check"
                    onClick={() => onToggle(chore, selected.date)}
                    aria-label={status === "completed" ? `ביטול סימון: ${chore.title}` : `סימון כבוצע: ${chore.title}`}
                  >
                    {status === "completed" && <Check size={18} strokeWidth={3} />}
                  </button>
                  <button className="task-body" onClick={() => onEdit(chore)} aria-label={`עריכת ${chore.title}`}>
                    <span className="task-icon" aria-hidden="true">{chore.icon}</span>
                    <span className="task-text">
                      <strong>{chore.title}</strong>
                      <small>{status === "skipped" ? "דילגתם הפעם" : meta}</small>
                    </span>
                  </button>
                  {status === "skipped" ? (
                    <button className="task-skip" onClick={() => onSkip(chore, selected.date)} aria-label={`ביטול דילוג: ${chore.title}`}>
                      <Undo2 size={15} aria-hidden="true" /> <span className="task-skip-label">ביטול</span>
                    </button>
                  ) : status !== "completed" && (
                    <button className="task-skip" onClick={() => onSkip(chore, selected.date)} aria-label={`דילוג על ${chore.title}`}>
                      <SkipForward size={15} aria-hidden="true" />
                      <span className="task-skip-label">דילוג</span>
                    </button>
                  )}
                  <button
                    className="task-delete"
                    onClick={() => onDelete(chore)}
                    aria-label={`מחיקת ${chore.title}`}
                    title="מחיקה"
                  >
                    <Trash2 size={16} />
                  </button>
                  {dayChores.length > 1 && (
                    <button
                      className="task-grip"
                      aria-label={`שינוי סדר: ${chore.title}. גררו למעלה או למטה, או השתמשו בחצים`}
                      title="גררו כדי לשנות עדיפות"
                      onPointerDown={(event) => startDrag(event, index)}
                      onPointerMove={moveDrag}
                      onPointerUp={() => endDrag(true)}
                      onPointerCancel={() => endDrag(false)}
                      onKeyDown={(event) => keyReorder(event, index)}
                    >
                      <GripVertical size={18} />
                    </button>
                  )}
                  {shopItems.length > 0 ? (
                    <div className="task-shopping">
                      <p className="task-shopping-head">
                        <ShoppingBasket size={15} aria-hidden="true" />
                        <span>רשימת קניות</span>
                        <b>{shopItems.length === 1 ? "מוצר אחד" : `${shopItems.length} מוצרים`}</b>
                      </p>
                      <ol>
                        {shopVisible.map((item, index) => (
                          <li key={index} className={item.checked ? "checked" : ""}>
                            <span className="shopping-num" aria-hidden="true">{index + 1}</span>
                            <button
                              type="button"
                              className="shopping-check"
                              onClick={() => onToggleShoppingItem(chore, index)}
                              aria-label={`${item.checked ? "ביטול סימון" : "סימון"} ${item.text}`}
                              aria-pressed={item.checked}
                            >
                              {item.checked ? <Check size={13} strokeWidth={3} /> : null}
                            </button>
                            <span className="shopping-text">{item.text}</span>
                          </li>
                        ))}
                      </ol>
                      {shopItems.length > SHOPPING_PREVIEW && (
                        <button
                          type="button"
                          className="task-shopping-more"
                          onClick={() => toggleNote(chore.id)}
                          aria-expanded={shopOpen}
                        >
                          {shopOpen ? "הצג פחות" : `עוד ${shopItems.length - SHOPPING_PREVIEW} מוצרים`}
                        </button>
                      )}
                    </div>
                  ) : note && (
                    <button
                      className={`task-note ${noteOpen ? "open" : ""}`}
                      onClick={() => toggleNote(chore.id)}
                      aria-expanded={noteOpen}
                    >
                      <StickyNote size={15} aria-hidden="true" />
                      <span>{note}</span>
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        ) : (
          <div className="empty">
            <span aria-hidden="true">🌤️</span>
            <strong>אין משימות ביום הזה</strong>
            <p className="muted">יום רגוע. רוצים להוסיף משהו?</p>
          </div>
        )}

        <button className="add-row" onClick={() => onAdd(selected.date)}>
          <span className="add-row-icon" aria-hidden="true"><Plus size={18} strokeWidth={2.6} /></span>
          <span>{selected.isToday ? "הוספת משימה להיום" : `הוספת משימה ליום ${selected.label}`}</span>
        </button>
      </section>

      <button className="fab" onClick={() => onAdd(selected.date)} aria-label="הוספת משימה">
        <Plus size={26} />
      </button>
    </>
  );
}
