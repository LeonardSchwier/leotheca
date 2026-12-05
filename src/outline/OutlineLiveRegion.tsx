import { outlineAnnouncement } from "./outlineAnnouncements";

export function OutlineLiveRegion() {
  return (
    <p class="sr-only" role="status">
      {outlineAnnouncement.value?.message ?? ""}
    </p>
  );
}
