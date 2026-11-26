import NotificationSettings from "@/components/pwa/NotificationSettings";

export default function SettingsPage() {
  return (
    <div className="p-6">
      <h1 className="text-3xl text-canyon">App & Notifications</h1>
      <p className="mt-1 text-sm text-ink/70">
        Manage meal-plan dinner reminders and grocery list alerts on this device.
      </p>
      <NotificationSettings />
    </div>
  );
}
