// CC0 sources https://polyhaven.com/a/old_sandstone_02 and /a/roof_slates_02
// Bake grazing light into the relief at source resolution, filtering only at export.
import sharp from 'sharp';
import fs from 'node:fs/promises';
for(const id of ['old_sandstone_02','roof_slates_02']){
  const get=async map=>{
    const url='https://dl.polyhaven.org/file/ph-assets/Textures/jpg/4k/'+id+'/'+id+'_'+map+'_4k.jpg';
    const res=await fetch(url);
    if(!res.ok)throw new Error(url+' '+res.status);
    return sharp(Buffer.from(await res.arrayBuffer())).removeAlpha().raw().toBuffer({resolveWithObject:true});
  };
  const {data,info}=await get('diff'),normal=await get('nor_gl');
  if(normal.data.length!==data.length)throw Error('incompatible maps');
  for(let i=0;i<data.length;i+=3){
    const relief=.96+(normal.data[i+1]-128)*.0036-(normal.data[i]-128)*.0022;
    for(let k=0;k<3;k++)data[i+k]=Math.min(255,Math.max(0,data[i+k]*relief));
  }
  const target='public/ph/tex/'+id+'.webp';
  await sharp(data,{raw:info}).resize(2048).webp({quality:85}).toFile(target);
  console.log(target,(await fs.stat(target)).size);
}
