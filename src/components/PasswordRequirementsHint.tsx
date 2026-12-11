import React from 'react';
import { Check, Circle } from 'lucide-react';
import { evaluatePasswordStrength } from '../services/authAccountService';
import type { Translations } from '../utils/translations/types';

interface PasswordRequirementsHintProps {
  password: string;
  username?: string;
  email?: string;
  t: Translations;
}

export const PasswordRequirementsHint: React.FC<PasswordRequirementsHintProps> = ({
  password,
  username,
  email,
  t,
}) => {
  const checks = evaluatePasswordStrength(password, { username, email });
  const hasInput = password.length > 0;

  const rules: Array<{ label: string; met: boolean; spanTwo?: boolean }> = [
    { label: t.authPassReqLength, met: checks.minLength },
    { label: t.authPassReqCase, met: checks.hasUppercase && checks.hasLowercase },
    { label: t.authPassReqNumber, met: checks.hasNumber },
    { label: t.authPassReqSymbol, met: checks.hasSymbol },
    {
      label: t.authPassReqNotCommon,
      met: hasInput && checks.notTrivial && checks.notContainsIdentifier,
      spanTwo: true,
    },
  ];

  return (
    <div className="pt-1 grid grid-cols-2 gap-x-2 gap-y-1">
      {rules.map((rule) => {
        const isActiveMet = hasInput && rule.met;
        return (
          <div
            key={rule.label}
            className={`flex items-center gap-1.5 text-[10px] leading-tight transition-colors ${
              rule.spanTwo ? 'col-span-2' : ''
            } ${
              isActiveMet
                ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                : 'text-slate-400 dark:text-slate-500'
            }`}
          >
            {isActiveMet ? (
              <Check className="w-3 h-3 shrink-0 text-emerald-600 dark:text-emerald-400" />
            ) : (
              <Circle className="w-2.5 h-2.5 shrink-0 opacity-60" />
            )}
            <span>{rule.label}</span>
          </div>
        );
      })}
    </div>
  );
};
