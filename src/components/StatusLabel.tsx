import { CheckCircle2, HelpCircle, AlertCircle, MinusCircle } from 'lucide-react';
import type { RequirementStatus } from '../../shared/types';

const STATUS_CONFIG: Record<
  RequirementStatus,
  {
    colorClass: string;
    icon: typeof CheckCircle2;
    hex: string;
  }
> = {
  Confirmed: {
    colorClass: 'text-[#15803D]',
    icon: CheckCircle2,
    hex: '#15803D',
  },
  Unclear: {
    colorClass: 'text-[#B45309]',
    icon: HelpCircle,
    hex: '#B45309',
  },
  Missing: {
    colorClass: 'text-[#B91C1C]',
    icon: AlertCircle,
    hex: '#B91C1C',
  },
  Excluded: {
    colorClass: 'text-[#475569]',
    icon: MinusCircle,
    hex: '#475569',
  },
};

export function getStatusHex(status: RequirementStatus): string {
  return STATUS_CONFIG[status]?.hex || '#475569';
}

export function StatusLabel({ status, className = '' }: { status: RequirementStatus; className?: string }) {
  const cfg = STATUS_CONFIG[status];
  const Icon = cfg.icon;
  return (
    <span className={`inline-flex items-center gap-1.5 text-[12px] font-medium whitespace-nowrap ${cfg.colorClass} ${className}`}>
      <Icon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
      <span>{status}</span>
    </span>
  );
}
