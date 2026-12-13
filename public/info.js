try {
  const settings=JSON.parse(localStorage.getItem('delhibus-display'))
  if (settings?.theme==='day') document.documentElement.dataset.theme='day'
  if (settings?.palette==='forest') document.documentElement.dataset.palette='forest'
} catch {
  // These pages also work when browser storage is disabled.
}

const note=document.getElementById('feedback')
if (note) {
  const result=document.getElementById('copied')
  const copy=document.getElementById('copy')
  note.oninput=()=>{
    copy.disabled=!note.value.trim()
    result.textContent=''
  }
  copy.onclick=async()=>{
    try {
      await navigator.clipboard.writeText(note.value)
      result.textContent='Copied to your clipboard. Nothing was sent.'
    } catch {
      note.focus()
      note.select()
      result.textContent='Your note is selected. Use Copy on your device.'
    }
  }
}
