import React, { useState } from 'react'
import { BookOpen, ChevronDown, Search } from 'lucide-react'
import Dialog from './Dialog'

const sections = [
  { title:'Home and Inbox', items:[
    ['Quick Note','Write in the scratchpad at the top of Home and choose Save note. You can also press Ctrl or ⌘ + Enter. Leave the notebook blank to save it to Inbox.'],
    ['Recent captures and review','Open a recent note to keep working on it. After 30 days without changes, review an older Inbox note and choose to keep it, move it, archive it from the editor, or send it to Trash.'],
    ['Daily Quest','Daily Quest shows tasks due today. Add one from Home or the Daily Quest tab. Open Upcoming tasks for future deadlines, overdue tasks, and tasks without a due date.'],
  ]},
  { title:'Notes and notebooks', items:[
    ['Write and organize','Select New note, choose a layout, and optionally pick a notebook. Available layouts include plain notes, checklists, shopping lists, timetables, and analytics.'],
    ['Search, pins and favorites','Use the search bar or Ctrl or ⌘ + K to find notes by title or content. Open a note and use More actions to pin, favorite, or duplicate it.'],
    ['Archive and Trash','Use More actions on a note to archive or trash it. Open the Archive or Trash tab to restore a note. Trash also has a permanent delete option.'],
    ['Notebook boards','Open a notebook and choose Open board. Drag cards by their handles or move them with the arrow keys. Check off list items, drop a PNG or JPEG, or link a second notebook.'],
  ]},
  { title:'Editing, lists and planning', items:[
    ['Editor shortcuts and focus mode','Press Enter from the title to start writing. Use Ctrl or ⌘ + S to save. Focus mode hides the extra controls while you write.'],
    ['Merge similar lists and review history','When Papertrail suggests a similar list, open Review merge and check the result before applying it. Use History to read or restore earlier versions.'],
    ['Tasks and reminders','Open Tasks to add work with a due date, priority, and status. You can also create a linked task from a note. Choose a due date of today to see the task on Home.'],
    ['Brainstorm notes and exports','Choose Turn into note to open an editable draft with your ideas and connections. Export PNG saves a picture of the board, including drawings.'],
    ['Brainstorm','Add boxes, drag them, and choose Connect to link two boxes in order. Choose Doodle to draw freehand and Save board to keep your work.'],
  ]},
  { title:'Privacy, sharing and files', items:[
    ['PIN locks','Set a PIN in Settings. Lock a note from More actions, or use Notebook settings to lock a notebook. Unlock it before viewing its content.'],
    ['Share and accept invites','Open an unlocked note you own and choose Share. Enter the other person’s account email and choose Can view or Can edit. They accept under Shared with me. You can change or remove their access later.'],
    ['Private attachments','Open a note and choose Files to attach or download a PNG, JPEG, or PDF. Access follows the note’s permissions.'],
    ['Export notes','Choose Export notes on Home or Export under All notes. Pick a single note or all accessible active notes, then choose Excel, Save as PDF, or Print as PDF.'],
  ]},
  { title:'Account and appearance', items:[
    ['Themes','Use the theme button in the top bar or choose Light, Dark, or System in Settings.'],
    ['Registration and recovery','Create an account and follow the verification link sent to your email. Use Forgot password or Resend verification on the sign-in page if needed.'],
    ['Sign out','Choose Sign out at the bottom of the vertical tabs.'],
  ]},
]

export default function WorkspaceHelp({onClose}:{onClose:()=>void}) {
  const [search,setSearch]=useState('')
  const query=search.trim().toLowerCase()
  const matching=sections.map(section=>({...section,items:section.items.filter(item=>[section.title,...item].some(text=>text.toLowerCase().includes(query)))})).filter(section=>section.items.length)
  return <Dialog title="Papertrail help" onClose={onClose} wide>
    <div className="paper-help grid gap-4">
      <label className="paper-help-search flex items-center gap-2"><Search size={18}/><input value={search} onChange={event=>setSearch(event.target.value)}
        aria-label="Search help" placeholder="Find a feature or ask how it works…"/></label>
      {matching.length===0 && <p>No matches. Try a word like “sharing” or “export”.</p>}
      {matching.map((section,index)=><details key={section.title} open={query ? true : index===0} className="paper-help-section">
        <summary className="flex items-center gap-2"><BookOpen size={16}/><strong>{section.title}</strong><ChevronDown size={16}/></summary>
        <dl className="grid gap-3">
          {section.items.map(([title,body])=><div key={title}><dt>{title}</dt><dd>{body}</dd></div>)}
        </dl>
      </details>)}
    </div>
  </Dialog>
}
