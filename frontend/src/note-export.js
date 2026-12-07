import { layouts } from './notes-model.mjs'

export function summarizeRow(row) {
  return [
    row.text,
    row.done === undefined ? '' : row.done ? 'Done' : 'To do',
    row.must ? 'Must buy' : '',
    row.quantity, row.price, row.day, row.start, row.end, row.location, row.value,
  ].filter(value => value != null && value !== '').join(' · ')
}

export async function notePdf(notes) {
  const [{default:pdfMake},{default:fonts}]=await Promise.all([
    import('pdfmake/build/pdfmake.js'),
    import('pdfmake/build/vfs_fonts.js'),
  ])
  pdfMake.addVirtualFileSystem(fonts)
  const content=[
    {text:'Papertrail notes',style:'heading'},
    ...notes.map(note=>({
      stack:[
        {text:note.title,style:'title'},
        {text:layouts[note.layout]||'Note',style:'label'},
        ...(note.body?[{text:note.body,margin:[0,0,0,6]}]:[]),
        ...(note.details?.length?[{ul:note.details.map(summarizeRow)}]:[]),
      ],
      margin:[0,0,0,18],
    })),
  ]
  const document=pdfMake.createPdf({
    info:{title:'Papertrail notes'},
    pageMargins:[42,42,42,48],
    content,
    styles:{
      heading:{fontSize:21,bold:true,color:'#593bc4',margin:[0,0,0,16]},
      title:{fontSize:15,bold:true,margin:[0,0,0,3]},
      label:{fontSize:9,color:'#655879',margin:[0,0,0,5]},
    },
    footer:(page,total)=>({text:page+' / '+total,alignment:'right',margin:[0,6,42,0],fontSize:9,color:'#655879'}),
  })
  return new Promise(resolve=>document.getBlob(resolve))
}

export function saveDownload(blob,name) {
  const url=URL.createObjectURL(blob)
  const link=document.createElement('a')
  link.href=url
  link.download=name
  link.click()
  setTimeout(()=>URL.revokeObjectURL(url),2000)
}
