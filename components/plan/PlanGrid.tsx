"use client";
import { useState, useTransition } from "react";
import { DAY_LABELS, isWeekend, mergeSlotsForDay } from "@/lib/plan/slots";
import SlotCell from "./SlotCell";
import AddSlotButton from "./AddSlotButton";
import RecipePickerSheet, { type RecipeOption } from "./RecipePickerSheet";
import CookSheet from "./CookSheet";
import { removeCustomSlot } from "@/lib/plan/actions";

type Slot = {
  dayIndex: number;
  slotKey: string;
  label: string;
  sortOrder: number;
  note: string | null;
  recipe: { id: string; title: string } | null;
  scale: number;
};

type OpenSlot = {
  dayIndex: number;
  slotKey: string;
  label: string;
  sortOrder: number;
  note: string | null;
  scale: number;
  recipeId: string | null;
};

export default function PlanGrid({
  weekStartKey,
  slots,
  recipes,
}: {
  weekStartKey: string;
  slots: Slot[];
  recipes: RecipeOption[];
}) {
  const [openSlot, setOpenSlot] = useState<OpenSlot | null>(null);
  const [cookSlot, setCookSlot] = useState<Slot | null>(null);
  const [, startRemoveTransition] = useTransition();

  const byDay = (d: number) => mergeSlotsForDay(slots, d);

  function handleRemove(dayIndex: number, slotKey: string) {
    startRemoveTransition(async () => {
      await removeCustomSlot(weekStartKey, dayIndex, slotKey);
    });
  }
  return (
    <>
      <div className="grid grid-cols-2 items-start gap-3 md:grid-cols-7" data-week={weekStartKey}>
        {DAY_LABELS.map((label, d) => (
          <div key={d} data-day={d}>
            <p className={`text-center text-sm font-bold ${isWeekend(d) ? "text-canyon" : "text-ink"}`}>{label}</p>
            <div className="mt-2 flex flex-col gap-2">
              {byDay(d).map((s) => (
                <SlotCell
                  key={s.slotKey}
                  slot={s}
                  onOpen={() =>
                    setOpenSlot({
                      dayIndex: s.dayIndex,
                      slotKey: s.slotKey,
                      label: s.label,
                      sortOrder: s.sortOrder,
                      note: s.note,
                      scale: s.scale,
                      recipeId: s.recipe?.id ?? null,
                    })
                  }
                  onCook={() => setCookSlot(s)}
                  onRemove={s.isCustom ? () => handleRemove(s.dayIndex, s.slotKey) : undefined}
                />
              ))}
              <AddSlotButton weekStartKey={weekStartKey} dayIndex={d} />
            </div>
          </div>
        ))}
      </div>
      {openSlot && (
        <RecipePickerSheet
          key={`${openSlot.dayIndex}-${openSlot.slotKey}`}
          weekStartKey={weekStartKey}
          dayIndex={openSlot.dayIndex}
          slotKey={openSlot.slotKey}
          label={openSlot.label}
          sortOrder={openSlot.sortOrder}
          initialNote={openSlot.note}
          initialScale={openSlot.scale}
          initialRecipeId={openSlot.recipeId}
          recipes={recipes}
          onClose={() => setOpenSlot(null)}
        />
      )}
      {cookSlot && cookSlot.recipe && (
        <CookSheet
          recipeId={cookSlot.recipe.id}
          scale={cookSlot.scale}
          onClose={() => setCookSlot(null)}
          onEdit={() => {
            setOpenSlot({
              dayIndex: cookSlot.dayIndex,
              slotKey: cookSlot.slotKey,
              label: cookSlot.label,
              sortOrder: cookSlot.sortOrder,
              note: cookSlot.note,
              scale: cookSlot.scale,
              recipeId: cookSlot.recipe?.id ?? null,
            });
            setCookSlot(null);
          }}
        />
      )}
    </>
  );
}
