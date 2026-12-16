// SlimeQuest icon (the launcher slime with the "Q" tail), for the navbar and the SlimeQuest tab.
import './slimequest.scss';

export function SlimeQuestIcon({
  size = 24,
  className = 'sq-nav-icon',
}: {
  size?: number;
  className?: string;
}) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      width={size}
      height={size}
      viewBox="24 24 60 60"
      className={className}
      aria-hidden="true"
      fill="none"
      stroke="currentColor"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <g transform="translate(-0.75 -8)">
        <path
          strokeWidth="5"
          d="M74,48 C69,44 63,42 56,42 C42,42 30,52 30,66 C30,71 33,74 38,73.5 C47,72 56,71.5 64,73 C69,74 72,75.5 74.5,77.5 C76.5,79 78,80.5 79.5,82"
        />
        <path
          strokeWidth="4"
          strokeLinecap="butt"
          strokeLinejoin="miter"
          d="M38.5,61.3 L44.4,55 L50.6,60.8 M58,60.6 L64.1,55 L69.8,61.1"
        />
      </g>
    </svg>
  );
}
