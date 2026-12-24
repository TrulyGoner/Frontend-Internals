import { IconFlowArrow } from './Icons';

interface FlowBadgeProps {
  toneClass?: string;
  pulse?: boolean;
  packetLabel?: string | null;
  packetKey?: string | number;
}

export function FlowBadge({ toneClass = '', pulse = false, packetLabel, packetKey }: FlowBadgeProps) {
  const showPacket = Boolean(toneClass && packetLabel);
  const classes = [
    'flow-badge',
    toneClass,
    pulse && toneClass ? 'is-pulse' : '',
    showPacket ? 'has-packet' : '',
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <div className={classes} aria-hidden="true">
      {showPacket && (
        <span key={packetKey} className={`flow-packet ${toneClass}`}>
          {packetLabel}
        </span>
      )}
      <IconFlowArrow />
    </div>
  );
}
