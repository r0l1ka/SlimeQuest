// SlimeQuest: devices joined to one point, for the list of devices on the headset's hotspot.
export function ConnectedDevicesIcon({ size = 24 }: { size?: number }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      height={size}
      width={size}
      viewBox="0 0 24 24"
    >
      <path
        d="M12 12V6M12 12L6 17M12 12L18 17"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.6"
      />
      <circle cx="12" cy="12" r="2.6" />
      <rect x="9" y="2" width="6" height="6" rx="1.8" />
      <rect x="2.5" y="15" width="6" height="6" rx="1.8" />
      <rect x="15.5" y="15" width="6" height="6" rx="1.8" />
    </svg>
  );
}
