import type { Tag } from "@prisma/client";
import IngredientRows from "./IngredientRows";
import TagPicker from "./TagPicker";
import FlagToggles from "./FlagToggles";
import StarRating from "./StarRating";
import type { ParsedIngredient } from "@/lib/recipes/ingredients";

type Initial = {
  title?: string; servings?: number; instructions?: string; notes?: string;
  ingredients?: ParsedIngredient[]; tagIds?: string[];
  flags?: Record<string, boolean>; tasteRating?: number | null; costRating?: number | null;
  mealType?: string | null; prepTimeMinutes?: number | null; fuelTier?: string | null;
  servingUnit?: string | null; estCalories?: number | null; estProteinG?: number | null;
  estCarbsG?: number | null; modularCarb?: boolean;
};

export default function RecipeForm({
  action, tags, initial, submitLabel,
}: {
  action: (form: FormData) => void | Promise<void>;
  tags: Tag[];
  initial?: Initial;
  submitLabel: string;
}) {
  const hasNutrition = Boolean(
    initial?.mealType ||
      initial?.fuelTier ||
      initial?.prepTimeMinutes != null ||
      initial?.servingUnit ||
      initial?.estCalories != null ||
      initial?.estProteinG != null ||
      initial?.estCarbsG != null ||
      initial?.modularCarb,
  );

  return (
    <form action={action} className="mx-auto flex max-w-2xl flex-col gap-6 p-6">
      <div>
        <label className="text-sm font-bold" htmlFor="title">Title</label>
        <input id="title" name="title" defaultValue={initial?.title} required className="w-full rounded-lg border-2 border-buttercream p-2" />
      </div>
      <div>
        <label className="text-sm font-bold" htmlFor="servings">Servings</label>
        <input id="servings" name="servings" type="number" min={1} defaultValue={initial?.servings ?? 1} className="w-24 rounded-lg border-2 border-buttercream p-2" />
      </div>
      <div>
        <p className="text-sm font-bold">Ingredients</p>
        <IngredientRows initial={initial?.ingredients} />
      </div>
      <div>
        <label className="text-sm font-bold" htmlFor="instructions">Instructions</label>
        <textarea id="instructions" name="instructions" defaultValue={initial?.instructions} rows={8} className="w-full rounded-lg border-2 border-buttercream p-2" />
      </div>
      <div>
        <label className="text-sm font-bold" htmlFor="notes">Notes</label>
        <textarea id="notes" name="notes" defaultValue={initial?.notes} rows={3} className="w-full rounded-lg border-2 border-buttercream p-2" />
      </div>
      <div>
        <p className="text-sm font-bold">Tags</p>
        <TagPicker tags={tags} initialIds={initial?.tagIds} />
      </div>
      <div>
        <p className="text-sm font-bold">Flags</p>
        <FlagToggles initial={initial?.flags} />
      </div>
      <div className="flex gap-6">
        <div><p className="text-sm font-bold">Taste</p><StarRating name="tasteRating" initial={initial?.tasteRating} /></div>
        <div><p className="text-sm font-bold">Cost</p><StarRating name="costRating" initial={initial?.costRating} /></div>
      </div>
      <details
        open={hasNutrition}
        className="rounded-2xl border-2 border-buttercream bg-card/60 p-4"
      >
        <summary className="cursor-pointer text-sm font-bold text-ink">
          Nutrition &amp; Planner Attributes (Optional — synced from Google Sheet)
        </summary>
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-bold text-ink/70" htmlFor="mealType">Meal type</label>
            <select
              id="mealType"
              name="mealType"
              defaultValue={initial?.mealType ?? ""}
              className="mt-1 w-full rounded-lg border-2 border-buttercream bg-cream p-2 text-sm"
            >
              <option value="">Auto from tags</option>
              <option value="Breakfast">Breakfast</option>
              <option value="Lunch">Lunch</option>
              <option value="Dinner">Dinner</option>
              <option value="Batch Prep">Batch Prep</option>
              <option value="Snack">Snack</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-ink/70" htmlFor="fuelTier">Fuel tier</label>
            <select
              id="fuelTier"
              name="fuelTier"
              defaultValue={initial?.fuelTier ?? ""}
              className="mt-1 w-full rounded-lg border-2 border-buttercream bg-cream p-2 text-sm"
            >
              <option value="">Unassigned</option>
              <option value="Rest/Cut">Rest/Cut</option>
              <option value="Run/Strength">Run/Strength</option>
              <option value="Long-Run Carb">Long-Run Carb</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-bold text-ink/70" htmlFor="prepTimeMinutes">Prep time (min)</label>
            <input
              id="prepTimeMinutes"
              name="prepTimeMinutes"
              type="number"
              min={0}
              defaultValue={initial?.prepTimeMinutes ?? ""}
              className="mt-1 w-full rounded-lg border-2 border-buttercream bg-cream p-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-ink/70" htmlFor="servingUnit">Serving unit</label>
            <input
              id="servingUnit"
              name="servingUnit"
              type="text"
              placeholder="e.g. 1 bowl"
              defaultValue={initial?.servingUnit ?? ""}
              className="mt-1 w-full rounded-lg border-2 border-buttercream bg-cream p-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-ink/70" htmlFor="estCalories">Est. calories</label>
            <input
              id="estCalories"
              name="estCalories"
              type="number"
              min={0}
              defaultValue={initial?.estCalories ?? ""}
              className="mt-1 w-full rounded-lg border-2 border-buttercream bg-cream p-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-ink/70" htmlFor="estProteinG">Est. protein (g)</label>
            <input
              id="estProteinG"
              name="estProteinG"
              type="number"
              min={0}
              defaultValue={initial?.estProteinG ?? ""}
              className="mt-1 w-full rounded-lg border-2 border-buttercream bg-cream p-2 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-bold text-ink/70" htmlFor="estCarbsG">Est. carbs (g)</label>
            <input
              id="estCarbsG"
              name="estCarbsG"
              type="number"
              min={0}
              defaultValue={initial?.estCarbsG ?? ""}
              className="mt-1 w-full rounded-lg border-2 border-buttercream bg-cream p-2 text-sm"
            />
          </div>
          <label className="flex items-center gap-2 self-end pb-2 text-sm font-bold text-ink">
            <input
              type="checkbox"
              name="modularCarb"
              defaultChecked={initial?.modularCarb ?? false}
              className="h-4 w-4 accent-canyon"
            />
            Modular carb base meal
          </label>
        </div>
      </details>
      <button type="submit" className="rounded-full bg-canyon px-4 py-2 font-bold text-white">{submitLabel}</button>
    </form>
  );
}
