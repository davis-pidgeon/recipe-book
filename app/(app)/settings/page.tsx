import EventSettings from "@/components/settings/EventSettings";
import NotificationSettings from "@/components/pwa/NotificationSettings";
import PlannerSettings from "@/components/settings/PlannerSettings";

export default function SettingsPage() {
  return (
    <div className="p-6">
      <h1 className="text-3xl text-canyon">App &amp; Notifications</h1>
      <p className="mt-1 text-sm text-ink/70">
        Manage meal-plan dinner reminders, weekly auto-drafting, and Google Sheets/Calendar sync.
      </p>
      <EventSettings />
      <NotificationSettings />
      <PlannerSettings />
    </div>
  );
}
