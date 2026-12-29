/**
 * The moving pictures of the setup page: what to press on each screen, for these answers
 * (steps.mjs), drawn by template/src/helper/guide.js. page.mjs puts this file into the page as it
 * stands. The words in ** ** must be the ones on the real screen; where that is not sure, the
 * sentence says what else it may be called.
 */
export function guides(a, names) {
  const main = a.mail?.[0] || 'your.name@gmail.com', connections = 'claude.ai/customize/connectors';
  const google = ['mail', 'calendar', 'drive'].filter(id => a.reads.includes(id)).map(id => names[id]);
  const microsoft = ['outlook', 'outlookcal', 'onedrive'].some(id => a.reads.includes(id));
  const needed = ['GitHub', ...google, ...(microsoft ? ['Microsoft 365'] : [])];
  const row = (x, done) => done ? { t: 'row', x, b: 'Connected', c: 'g-done' } : { t: 'row', x, b: 'Connect' };
  return {
    claude: [
      { at: 'claude.ai', say: 'Press **Get Claude Pro** below. Sign in with your Google account, or with your email address.', body: [{ t: 'h', x: 'Welcome to Claude' }, { t: 'btn', x: 'Continue with Google', hit: 1 }, { t: 'btn', x: 'Continue with email' }] },
      { at: 'claude.ai', say: 'Choose **Pro**. It is the smallest plan that can run a briefing.', body: [{ t: 'h', x: 'Choose a plan' }, { t: 'pick', x: 'Free', on: 1 }, { t: 'pick', x: 'Pro', hit: 1 }, { t: 'pick', x: 'Max' }] },
      { at: 'claude.ai', say: 'Fill in your card and confirm. You can cancel at any time in Claude’s settings, under Billing.', body: [{ t: 'h', x: 'Pay for Pro' }, { t: 'field', x: 'Card number', v: '•••• •••• •••• ••••' }, { t: 'btn', x: 'Subscribe', c: 'dark', hit: 1 }] },
      { at: 'claude.ai', say: 'You see a box to write to Claude in? Then you’re done. Come back here.', body: [{ t: 'h', x: 'Good morning' }, { t: 'field', x: 'Write to Claude', v: '' }] }
    ],
    owner: [
      { at: 'claude.ai/admin-settings/connectors', say: 'Press **Open the connections** below. Then press **Browse connectors** on that page.', body: [{ t: 'h', x: 'Connectors' }, { t: 'p', x: 'For everyone on your plan' }, { t: 'btn', x: 'Browse connectors', hit: 1 }] },
      ...needed.map((x, i) => ({ at: 'claude.ai/admin-settings/connectors', say: i ? `The same for **${x}**.${i === needed.length - 1 ? ' If one of them is there already, leave it as it is.' : ''}` : `Choose **${x}** and press **Add to your team**.`, body: [{ t: 'h', x: 'Connectors' }, ...needed.map((name, k) => k === i ? { t: 'row', x: name, b: 'Add to your team', then: 'Added', hit: 1 } : k < i ? { t: 'row', x: name, b: 'Added', c: 'g-done' } : { t: 'row', x: name, b: 'Add to your team' }).slice(Math.max(0, i - 1), Math.max(0, i - 1) + 2)] })),
      { at: 'claude.ai/admin-settings/capabilities', say: 'Now press **Open the capabilities** below. Under **Remote sessions**, switch on **Scheduled tasks**. That lets the briefing come every morning.', body: [{ t: 'h', x: 'Remote sessions' }, { t: 'switch', x: 'Scheduled tasks', hit: 1 }] }
    ],
    signup: [
      ...(a.google ? [{ at: 'github.com/signup', say: 'The quickest way: press **Continue with Google** and choose your account. Then you need no new password.', body: [{ t: 'h', x: 'Sign up for GitHub' }, { t: 'btn', x: 'Continue with Google', hit: 1 }, { t: 'p', x: 'or' }, { t: 'field', x: 'Email', v: '' }] }] : []),
      { at: 'github.com/signup', say: `${a.google ? 'Or fill in' : 'Fill in'} your email and make up a password. Write the password down.`, body: [{ t: 'h', x: 'Sign up for GitHub' }, { t: 'field', x: 'Email', v: a.google ? main : 'your.name@outlook.com' }, { t: 'field', x: 'Password', type: '••••••••••••••••' }] },
      { at: 'github.com/signup', say: 'Make up a **Username**. Any will do, nobody has to know it. If it is taken, add a number.', body: [{ t: 'h', x: 'Sign up for GitHub' }, { t: 'field', x: 'Username', type: 'my-briefing-2718' }, { t: 'btn', x: 'Create account', c: 'dark' }] },
      { at: 'github.com/signup', say: 'Press **Create account**. GitHub may show a small puzzle first, to see that you’re a person.', body: [{ t: 'h', x: 'Sign up for GitHub' }, { t: 'field', x: 'Username', v: 'my-briefing-2718' }, { t: 'btn', x: 'Create account', c: 'dark', hit: 1 }] },
      { at: 'github.com', say: 'If GitHub sends a code to your email, type it in. If it asks questions about you, skip them. You never need to pay here.', body: [{ t: 'h', x: 'Check your email' }, { t: 'field', x: 'Code', type: '4 8 2 0 5 1' }] }
    ],
    github: [
      { at: 'claude.ai/connect-github', say: 'Press **1. Connect** below. If Claude asks you to sign in first, do that.', body: [{ t: 'h', x: 'Connect GitHub to Claude' }, { t: 'btn', x: 'Connect GitHub', c: 'dark', hit: 1 }] },
      { at: 'github.com', say: 'GitHub asks whether Claude may do this. Press the green button, **Authorize**.', body: [{ t: 'h', x: 'Claude asks for permission' }, { t: 'btn', x: 'Cancel' }, { t: 'btn', x: 'Authorize', c: 'green', hit: 1 }] },
      { at: 'github.com/apps/claude', say: 'Come back here and press **2. Let it in** below. Choose **All repositories**. Your briefing’s folder doesn’t exist yet, so you can’t pick it by name.', body: [{ t: 'h', x: 'Install Claude' }, { t: 'pick', x: 'All repositories', hit: 1 }, { t: 'pick', x: 'Only select repositories', on: 1 }] },
      { at: 'github.com/apps/claude', say: 'Press the green button, **Install**. It may say **Save** or **Install & Authorize**.', body: [{ t: 'h', x: 'Install Claude' }, { t: 'pick', x: 'All repositories', on: 1 }, { t: 'pick', x: 'Only select repositories' }, { t: 'btn', x: 'Install', c: 'green', hit: 1 }] },
      { at: 'claude.ai/code', say: 'Claude shows a button **Skip** somewhere? Don’t press it. That’s all, come back here.', body: [{ t: 'h', x: 'GitHub is connected' }, { t: 'row', x: 'GitHub', b: 'Connected', c: 'g-done' }] }
    ],
    connect: [
      ...google.flatMap((x, i) => {
        const list = google.map((name, k) => row(name, k < i)), all = [...list]; all[i] = { ...row(x), hit: 1 };
        return i ? [{ at: connections, say: `Now the same for **${x}**: **Connect**, the same account, **Allow**.`, body: [{ t: 'h', x: 'Connectors' }, ...all.map((r, k) => k === i ? { ...r, then: 'Connected' } : r)] }] : [
          { at: connections, say: `Press **Open Claude’s connections** below. Then press **Connect** beside **${x}**. It isn’t in the list? Press the **+** beside Connectors and search for it.`, body: [{ t: 'h', x: 'Connectors' }, ...all] },
          { at: 'accounts.google.com', say: a.google > 1 ? `Choose the account you use most${a.mail?.[0] ? `, **${main}**` : ''}.` : 'Choose your Google account.', body: [{ t: 'h', x: 'Choose an account' }, { t: 'row', x: main, hit: 1 }, { t: 'row', x: 'Use another account' }] },
          { at: 'accounts.google.com', say: 'If there are boxes, tick them all. Google lists more than reading here. Your briefing only reads.', body: [{ t: 'h', x: 'Claude wants access' }, { t: 'tick', x: 'Select all', hit: 1 }, { t: 'btn', x: 'Continue', c: 'blue' }] },
          { at: 'accounts.google.com', say: 'Press **Continue**. It may say **Allow**.', body: [{ t: 'h', x: 'Claude wants access' }, { t: 'tick', x: 'Select all', on: 1 }, { t: 'btn', x: 'Continue', c: 'blue', hit: 1 }] }
        ];
      }),
      ...(a.plan !== 'business' && a.google > 1 && google.some(x => x !== names.calendar) ? [{ at: connections, say: `Your other accounts: press **${google.find(x => x !== names.calendar)}**, then **Add another account**. You don’t see that? Go on, Claude has another way.`, body: [{ t: 'h', x: google.find(x => x !== names.calendar) }, { t: 'row', x: main, b: 'Connected', c: 'g-done' }, { t: 'btn', x: 'Add another account', hit: 1 }] }] : []),
      ...(microsoft ? [
        { at: connections, say: `${google.length ? 'Now press' : 'Press **Open Claude’s connections** below. Then press'} **Connect** beside **Microsoft 365**. It covers Outlook and OneDrive.`, body: [{ t: 'h', x: 'Connectors' }, { ...row('Microsoft 365'), hit: 1 }] },
        { at: 'login.microsoftonline.com', say: 'Sign in with your Microsoft account and press **Accept**.', body: [{ t: 'h', x: 'Permissions requested' }, { t: 'p', x: 'Claude would like to use your mail, calendar and files' }, { t: 'btn', x: 'Accept', c: 'blue', hit: 1 }] },
        { at: 'login.microsoftonline.com', say: 'It says **Need admin approval**? Then it’s a work account, and your company decides. Go on here. Claude tells you what to send them.', body: [{ t: 'h', x: 'Need admin approval' }, { t: 'p', x: 'Only with some work and school accounts' }] }
      ] : [])
    ],
    start: [
      ...(a.plan === 'business' ? [{ at: 'claude.ai/code', say: 'Press **Open Claude** below. The first time, you may see a form called **Create your first cloud environment**. Change nothing and press **Create & finish**.', body: [{ t: 'h', x: 'Create your first cloud environment' }, { t: 'field', x: 'Name', v: 'Default' }, { t: 'btn', x: 'Create & finish', c: 'dark', hit: 1 }] }] : []),
      { at: 'claude.ai/code', say: `${a.plan === 'business' ? 'Your' : 'Press **Open Claude** below. Your'} message is already in the box. Press the small button with the folder, just below it.`, body: [{ t: 'field', x: 'Message', v: 'Please set up a daily briefing for me…' }, { t: 'btn', x: 'Select a repository', hit: 1 }] },
      { at: 'claude.ai/code', say: 'Choose **No repository**. It may be called **Start from scratch**.', body: [{ t: 'field', x: 'Search', v: '' }, { t: 'pick', x: 'No repository', hit: 1 }, { t: 'p', x: 'If you see other names here, leave them.' }] },
      { at: 'claude.ai/code', say: 'Press the arrow to send it. The Enter key does the same.', body: [{ t: 'field', x: 'Message', v: 'Please set up a daily briefing for me…' }, { t: 'btn', x: '↑', c: 'dark', hit: 1 }] },
      { at: 'claude.ai/code', say: 'Claude starts. If it asks whether it may do something, press **Allow**. You can leave the window open and do something else.', body: [{ t: 'p', x: 'Claude wants to make your private folder' }, { t: 'btn', x: 'Allow', c: 'dark', hit: 1 }] }
    ],
    contacts: [
      { say: 'Press the **apple** at the top left of your Mac, then **System Settings**. Older Macs say **System Preferences**.', body: [{ t: 'row', x: 'About This Mac' }, { t: 'row', x: 'System Settings…', hit: 1 }, { t: 'row', x: 'App Store…' }] },
      { at: 'System Settings', say: 'In the list on the left, press **Internet Accounts**. You may have to scroll down.', body: [{ t: 'row', x: 'Passwords' }, { t: 'row', x: 'Internet Accounts', hit: 1 }, { t: 'row', x: 'Game Center' }] },
      { at: 'Internet Accounts', say: 'Press **iCloud**. Are your contacts with Google? Then press **Google**. You don’t know? Do both, one after the other.', body: [{ t: 'h', x: 'Internet Accounts' }, { t: 'row', x: 'iCloud', hit: 1 }, { t: 'row', x: 'Google' }] },
      { at: 'iCloud', say: 'Switch on **Contacts**. You don’t see it? Press **Show All** first. It may say **See All**.', body: [{ t: 'h', x: 'Saved to iCloud' }, { t: 'switch', x: 'Photos' }, { t: 'switch', x: 'Contacts', hit: 1 }] },
      { at: 'iPhone', say: 'Now your iPhone: open **Settings**, press your name at the top, then **iCloud**, and switch on **Contacts** there too. If it asks, press **Merge**.', body: [{ t: 'h', x: 'iCloud' }, { t: 'switch', x: 'Mail' }, { t: 'switch', x: 'Contacts', hit: 1 }] },
      { at: 'Contacts', say: 'Open the app **Contacts** on your Mac. You see the people you know? Then it’s done. It can take a few minutes until they are all there.', body: [{ t: 'h', x: 'All Contacts' }, { t: 'row', x: 'Joan Reyes' }, { t: 'row', x: 'Lena Ortiz' }, { t: 'row', x: 'Rosa Lind' }] }
    ],
    texts: [
      { say: 'At your Mac, press **Command** and the **space bar** together.', body: [{ t: 'keys', x: ['⌘ Command', 'Space'], hit: 1 }] },
      { say: 'Type **Terminal** and press **Return**.', body: [{ t: 'field', x: 'Search', type: 'Terminal' }] },
      { at: 'Terminal', say: 'Copy the line Claude gave you. Click into the white or black window, press **Command** and **V**, then **Return**.', body: [{ t: 'code', x: 'bash -c "$(curl -fsSL …' }, { t: 'keys', x: ['⌘ Command', 'V'], hit: 1 }] },
      { say: 'A window from Apple may ask to install tools. Press **Install** and wait until it is done. Then click the Terminal window and press **Return**.', body: [{ t: 'h', x: 'Install the command line developer tools?' }, { t: 'btn', x: 'Install', c: 'blue', hit: 1 }] },
      { at: 'github.com', say: 'GitHub opens by itself. As **Title**, write **Briefing texts**.', body: [{ t: 'h', x: 'Add new' }, { t: 'field', x: 'Title', type: 'Briefing texts' }, { t: 'field', x: 'Key', v: '' }] },
      { at: 'github.com', say: 'Click into the big box **Key** and press **Command** and **V**. The key was copied for you.', body: [{ t: 'h', x: 'Add new' }, { t: 'field', x: 'Title', v: 'Briefing texts' }, { t: 'field', x: 'Key', type: 'ssh-ed25519 AAAAC3Nz…' }] },
      { at: 'github.com', say: 'Tick **Allow write access**. Without it nothing arrives.', body: [{ t: 'field', x: 'Key', v: 'ssh-ed25519 AAAAC3Nz…' }, { t: 'tick', x: 'Allow write access', hit: 1 }, { t: 'btn', x: 'Add key', c: 'green' }] },
      { at: 'github.com', say: 'Press **Add key**. Then click the Terminal window and press **Return**.', body: [{ t: 'field', x: 'Key', v: 'ssh-ed25519 AAAAC3Nz…' }, { t: 'tick', x: 'Allow write access', on: 1 }, { t: 'btn', x: 'Add key', c: 'green', hit: 1 }] },
      { at: 'Privacy & Security', say: 'Two windows open. Drag **Briefing Texts** from the one into the list **Full Disk Access** in the other, and switch it on.', body: [{ t: 'h', x: 'Full Disk Access' }, { t: 'switch', x: 'Briefing Texts', hit: 1 }] },
      { at: 'Terminal', say: 'Press **Return** in the Terminal window once more. When it says **Step 4 of 4 is done**, close it and tell Claude “done”.', body: [{ t: 'code', x: 'Step 4 of 4 is done.\nYou can close this window.' }] }
    ],
    task: [
      { at: 'claude.ai/code/routines', say: 'Open the page Claude names and press **Daily briefing**.', body: [{ t: 'h', x: 'Scheduled tasks' }, { t: 'row', x: 'Daily briefing', hit: 1 }] },
      { at: 'claude.ai/code/routines', say: 'Open the menu beside the name and press **Edit**.', body: [{ t: 'h', x: 'Daily briefing' }, { t: 'btn', x: 'Edit', hit: 1 }, { t: 'btn', x: 'Run now' }] },
      { at: 'claude.ai/code/routines', say: 'In the row **Repository**, choose **daily-briefing**.', body: [{ t: 'h', x: 'Repository' }, { t: 'pick', x: 'daily-briefing', hit: 1 }] },
      { at: 'claude.ai/code/routines', say: 'Press **Save changes**, go back to Claude and write “done”.', body: [{ t: 'row', x: 'Repository', b: 'daily-briefing' }, { t: 'btn', x: 'Save changes', c: 'dark', hit: 1 }] }
    ]
  };
}
