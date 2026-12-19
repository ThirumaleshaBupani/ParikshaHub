import { spawn } from 'node:child_process';
import { readFileSync as read, writeFileSync as write, cpSync, mkdtempSync, rmSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { parseEnv } from 'node:util';
import { randomUUID, randomBytes, createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
import net from 'node:net';

const root = join(import.meta.dirname, '..'), backend = join(root, 'backend');
const req = createRequire(join(backend, 'package.json'));
const check = process.argv.includes('--check');
const tag = 'ph_test_' + randomUUID().replaceAll('-', '');
const rows = [], children = new Set();
let temp, db, admin, queue, env, schemaCreated = false;
const text = path => read(path, 'utf8');
function local(host) {
  assert(['localhost','127.0.0.1','[::1]','::1'].includes(host), 'Only local test services are supported');
}
function launch(args, cwd, config, timeout=120000) {
  const child = spawn(process.execPath, args, {cwd, env:config, stdio:['ignore','pipe','pipe']});
  children.add(child);
  let output = '', timedOut = false;
  for (const pipe of [child.stdout,child.stderr]) {
    pipe.setEncoding('utf8');
    pipe.on('data', chunk => {output = (output+chunk).slice(-32000); process.stdout.write(chunk)});
  }
  const timer = setTimeout(()=>{timedOut=true; child.kill()},timeout);
  const done = new Promise(resolve=>{
    child.on('error', err=>console.error(err.message));
    child.on('close', code=>{
      clearTimeout(timer); children.delete(child); resolve({code,output,timedOut});
    });
  });
  return {child,done};
}
async function stop(proc) {
  if (!proc) return;
  if (children.has(proc.child)) proc.child.kill();
  await proc.done;
}
async function execute(args,cwd=backend,config=env,expected=0,ms=120000) {
  const result=await launch(args,cwd,config,ms).done;
  assert(!result.timedOut, 'Process timed out: '+args.at(-1));
  assert.equal(result.code,expected,'Unexpected exit from '+args.at(-1));
  return result.output;
}
const ts = file=>['--import','tsx',join(temp,file+'.ts')];
const script = name=>execute(ts('scripts/'+name));
async function waitFor(fn,ms,label) {
  const deadline=Date.now()+ms;
  while(Date.now()<deadline) {
    if(await fn()) return;
    await sleep(1000);
  }
  throw Error('Timed out waiting for '+label);
}
async function scenario(name,fn) {
  const start=Date.now();
  console.log('\n--- '+name+' ---');
  try {
    await fn();
    rows.push({name,result:'PASS',ms:Date.now()-start});
  } catch(e) {
    rows.push({name,result:'FAIL',ms:Date.now()-start});
    console.error(e.message);
    process.exitCode=1;
  }
}
function patch(path,pattern,replacement) {
  const s=text(path);
  const updated=s.replace(pattern,replacement);
  assert.notEqual(updated,s,'Unexpected source format in '+path);
  write(path,updated);
}
async function portCheck(port) {
  return new Promise(resolve=>{
    const socket=net.createConnection({host:'127.0.0.1',port});
    const finish=ok=>{socket.destroy();resolve(ok)};
    socket.setTimeout(2000);
    socket.once('connect',()=>finish(true));
    socket.once('error',()=>finish(false));
    socket.once('timeout',()=>finish(false));
  });
}
async function main() {
  const base={...process.env,...parseEnv(text(join(root,'.env')))};
  const schema=text(join(backend,'prisma/schema.prisma'));
  const key=schema.match(/^\s*url\s*=\s*env\("([^"]+)"\)/m)?.[1];
  assert(key && base[key], 'Cannot locate backend Prisma URL variable');
  assert(!/^\s*directUrl\s*=/m.test(schema),'Separate directUrl needs manual test configuration');
  const url=new URL(base[key]); local(url.hostname);
  assert.equal(url.pathname,'/parikshahub','Expected the local parikshahub database');
  assert(!url.searchParams.has('options'),'Unexpected database options');
  local(base.REDIS_HOST || '127.0.0.1');
  const host=base.MINIO_ENDPOINT || '';
  local(new URL(host.includes('://')?host:'http://'+host).hostname);
  const {PrismaClient}=req('@prisma/client');
  const {Queue}=req('bullmq');
  req.resolve('tsx');
  for (const f of ['tests/payment.test.mjs','backend/prisma/seed.mjs','backend/src/server.ts',
    ...['test-concurrency','prepare-crash-test','verify-admit-recovery','test-resumable-upload',
    'test-score-recalculation'].map(n=>'backend/scripts/'+n+'.ts')]) {
    assert(existsSync(join(root,f)), 'Missing '+f);
  }
  url.searchParams.set('schema',tag);
  env={...base,[key]:url.href,PORT:'15007',ALLOCATION_ADMIN_KEY:randomBytes(32).toString('hex'),
    SIMULATE_ADMIT_CRASH:'false'};
  const needed=[5000,5001,5002,Number(base.REDIS_PORT||6379),Number(base.MINIO_PORT||9000),Number(url.port||5432)];
  const missing=[];
  for(const port of new Set(needed)){
    const ready=await portCheck(port);
    console.log('Port',port,ready?'listening':'unavailable');
    if(!ready) missing.push(port);
  }
  assert(!missing.length,'Start services on ports '+missing.join(', '));
  assert(!await portCheck(15007),'Test port 15007 is occupied');
  await execute(['-e',"require('child_process').execFileSync('docker',['compose','exec','-T','postgres','psql','-U','pariksha','-d','parikshahub_payments','-Atc','SELECT 1'])"],root,base);
  temp=mkdtempSync(join(backend,'.ph-run-'));
  for(const dir of ['src','scripts']) cpSync(join(backend,dir),join(temp,dir),{recursive:true});
  // Only change infrastructure addresses in this temporary copy. All assertions stay intact.
  for(const name of ['test-concurrency','test-resumable-upload']) {
    patch(join(temp,'scripts',name+'.ts'),/http:\/\/(localhost|127\.0\.0\.1):5000/g,'http://127.0.0.1:15007');
  }
  patch(join(temp,'src/queues/admitCard.queue.ts'),/(['"])admit-card-generation\1/,JSON.stringify(tag));
  patch(join(temp,'src/server.ts'),/app\.listen\(PORT,\s*\(\)\s*=>/, 'app.listen(PORT, "127.0.0.1", () =>');
  admin=new PrismaClient({datasourceUrl:base[key]});
  await admin.$queryRawUnsafe('SELECT 1');
  console.log('Preflight passed. Confirm the payment outbox and consumer workers are running.');
  if(check) return;
  await scenario('01 Payment',async()=>{
    await execute(['--test','tests/payment.test.mjs'],root,base,0,180000);
  });
  // Only this run's random schema may be created or dropped.
  await admin.$executeRawUnsafe('CREATE SCHEMA "'+tag+'"');
  schemaCreated=true;
  db=new PrismaClient({datasourceUrl:url.href});
  const [current]=await db.$queryRawUnsafe('SELECT current_schema()::text AS name');
  assert.equal(current.name,tag);
  await execute(['node_modules/prisma/build/index.js','db','push','--skip-generate']);
  await execute(['prisma/seed.mjs']);
  assert.equal(await db.application.count(),0);
  assert.equal(await db.examSeat.count(),800);
  const api=launch(ts('src/server'),backend,env,600000);
  await waitFor(async()=>{
    if(!children.has(api.child)) throw Error('Temporary backend exited');
    try {
      const r=await fetch('http://127.0.0.1:15007/api/allocations/summary',{
        headers:{'x-admin-key':env.ALLOCATION_ADMIN_KEY},signal:AbortSignal.timeout(3000)});
      return r.ok && (await r.json()).data.availableSeats===800;
    } catch{return false}
  },25000,'isolated backend');
  await scenario('02 Concurrent seat allocation',()=>script('test-concurrency'));
  await scenario('04 Worker crash and restart',async()=>{
    queue=new Queue(tag,{connection:{host:env.REDIS_HOST||'127.0.0.1',port:Number(env.REDIS_PORT||6379)}});
    await script('prepare-crash-test');
    const workerArgs=ts('src/workers/admitCard.worker');
    const log=await execute(workerArgs,backend,{...env,SIMULATE_ADMIT_CRASH:'true'},86,45000);
    assert(log.includes('SIMULATED CRASH AFTER PDF UPLOAD'),'Missing crash marker');
    const before=await db.admitCard.findFirstOrThrow();
    assert.equal(before.status,'PROCESSING');
    const {S3Client,GetObjectCommand}=req('@aws-sdk/client-s3');
    const endpoint=new URL(host.includes('://')?host:'http://'+host);
    if(!endpoint.port) endpoint.port=env.MINIO_PORT;
    const s3=new S3Client({endpoint:endpoint.origin,region:'us-east-1',forcePathStyle:true,
      credentials:{accessKeyId:env.MINIO_ROOT_USER,secretAccessKey:env.MINIO_ROOT_PASSWORD}});
    const object=await s3.send(new GetObjectCommand({Bucket:'admit-cards',Key:before.objectKey}));
    const digest=createHash('sha256').update(await object.Body.transformToByteArray()).digest('hex');
    s3.destroy();
    const restart=launch(workerArgs,backend,env,180000);
    try {
      console.log('Waiting for the 60-second lease and automatic recovery...');
      await waitFor(async()=>{
        if(!children.has(restart.child)) throw Error('Recovery worker exited');
        return await db.admitCard.count({where:{id:before.id,status:'COMPLETED'}})===1;
      },150000,'worker recovery');
      await script('verify-admit-recovery');
      const after=await db.admitCard.findUniqueOrThrow({where:{id:before.id}});
      assert.equal(after.checksum,digest,'Recovery changed the uploaded PDF');
      assert.equal(after.objectKey,before.objectKey);
    } finally {await stop(restart)}
  });
  await scenario('07 Resumable uploads',async()=>{
    await db.application.create({data:{applicationNo:tag,fullName:'Upload Test',email:tag+'@example.com',
      dateOfBirth:new Date('2001-01-01'),districtPref1:'Hyderabad',districtPref2:'Warangal',
      districtPref3:'Karimnagar',feeWaived:true,status:'CONFIRMED',needsScribe:false,needsGroundFloor:false}});
    await script('test-resumable-upload');
  });
  await scenario('10 Answer key revision',()=>script('test-score-recalculation'));
  await stop(api);
}
process.once('SIGINT',()=>{for(const c of children)c.kill();process.exit(130)});
try {await main()} catch(e){ console.error('Runner stopped:',e.message);process.exitCode=1 }
finally {
  for(const child of children) child.kill();
  async function clean(fn){try {await fn()} catch(e){console.error('Cleanup:',e.message);process.exitCode=1}}
  if(queue) {
    await clean(()=>queue.obliterate({force:true}));
    await clean(()=>queue.close());
  }
  if(db) await clean(()=>db.$disconnect());
  if(schemaCreated && /^ph_test_[a-f0-9]{32}$/.test(tag)) {
    await clean(()=>admin.$executeRawUnsafe('DROP SCHEMA "'+tag+'" CASCADE'));
  }
  if(admin) await clean(()=>admin.$disconnect());
  if(temp) await clean(()=>rmSync(temp,{recursive:true,force:true,maxRetries:5}));
  if(!check){
    console.table(rows);
    const passed=rows.filter(r=>r.result==='PASS').length;
    console.log(passed+'/5 passed, '+(5-rows.length)+' not run');
    if(passed!==5) process.exitCode=1;
    write(join(root,'scenario-results.json'),JSON.stringify({timestamp:new Date().toISOString(),tag,passed,rows},null,2));
  }
}
