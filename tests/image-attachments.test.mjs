import { expect, test } from 'bun:test'
import { allowedEntry, filePage } from '../public/dopame-folder-import.js'
import { validateImage, savedImage } from '../public/dopame-image-attachments.js'

const png = Uint8Array.from([137,80,78,71,13,10,26,10])
const entry = {kind:'file', name:'Proof.png', size:8}
test('Downloads selection only allows concrete listed raster basenames up to 32 MiB', () => {
  for (const bad of [{name:'../other.png'},{name:'dir\\other.png'},{name:'bad\0.png'},{kind:'symlink'},{name:'.png'},{size:-1},{size:32*1024*1024+1},{name:'x.svg'}])
    expect(allowedEntry({...entry,...bad},['png'])).toBe(false)
  expect(filePage([entry,{...entry,name:'hidden.txt'}],['png'])).toEqual({items:[entry],total:1})
})
test('image selection rejects a file whose raster signature, type or extension disagrees', async () => {
  for (const [data, name, type] of [[png, 'proof.PNG', 'image/png'],[new TextEncoder().encode('GIF89a'), 'Test.gif', 'image/gif']])
    await validateImage(new File([data],name,{type}))
  for (const file of [new File(['text'],'bad.png'),new File([png],'bad.jpg'),new File([png],'bad.png',{type:'image/gif'}),new File([png],'bad.svg'),new File([],'none.png')])
    await expect(validateImage(file)).rejects.toThrow()
})
test('a receipt must be exactly one new matching attachment, never a duplicate old filename', () => {
  const old = {id:'a',name:'map.png'}, fresh = {id:'b',name:'map.png'}, before = new Set(['a'])
  expect(savedImage([old],before,'map.png')).toBe(null)
  expect(savedImage([old,{id:'c',name:'other.png'}],before,'map.png')).toBe(null)
  expect(savedImage([old,fresh],before,'map.png')).toBe(fresh)
  expect(savedImage([fresh,{...fresh,id:'c'}],before,'map.png')).toBe(null)
})
