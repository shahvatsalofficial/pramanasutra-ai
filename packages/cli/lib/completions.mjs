// SPDX-License-Identifier: Apache-2.0
// Copyright (c) Vatsal Shah

export const SHELLS = ['bash', 'zsh', 'fish', 'powershell'];

/** Prints a completion script for one shell. It only lists command names. It runs nothing. */
export function completionScript(shell, commands) {
  if (!SHELLS.includes(shell)) throw new Error('Use completions bash, zsh, fish, or powershell');
  const list = commands.join(' ');
  if (shell === 'bash') return `_pramanasutra() { COMPREPLY=( $(compgen -W "${list}" -- "\${COMP_WORDS[COMP_CWORD]}") ); }\ncomplete -F _pramanasutra pramanasutra\n`;
  if (shell === 'zsh') return `#compdef pramanasutra\n_arguments '1:command:(${list})'\n`;
  if (shell === 'fish') return `complete -c pramanasutra -f -n '__fish_use_subcommand' -a '${list}'\n`;
  return `Register-ArgumentCompleter -Native -CommandName pramanasutra -ScriptBlock {\n  param($word)\n  '${list}'.Split(' ') | Where-Object { $_ -like "$word*" } | ForEach-Object { [System.Management.Automation.CompletionResult]::new($_, $_, 'ParameterValue', $_) }\n}\n`;
}
