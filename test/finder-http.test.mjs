import { test } from 'node:test';
import assert from 'node:assert/strict';
import worker from '../cloudflare/finder.js';

test('remote finder serves both read-only tools and keeps the query out of upstream requests', async () => {
  const urls = [];
  const env = { SITE: { fetch(url) {
    urls.push(url);
    return Response.json(url.endsWith('index.json') ? {format:1,plugins:[
      {name:'demo',description:{en:'Export notes'},versions:[{version:'1.0.0',source:{type:'npm'}}]}
    ]} : {plugins:{}});
  } } };
  const call = async (method, params) => {
    const request = new Request('https://mcp.dshopen.org/mcp', {
      method:'POST', headers:{'content-type':'application/json',accept:'application/json, text/event-stream'},
      body:JSON.stringify({jsonrpc:'2.0',id:1,method,params})
    });
    const response = await worker.fetch(request,env);
    assert.equal(response.status,200);
    const body = await response.text();
    return JSON.parse(body.match(/^data: (.*)$/m)?.[1] ?? body).result;
  };
  const list = await call('tools/list',{});
  assert.equal(list.tools.length,2);
  for (const [name,args] of [['get_dsh_plugin',{name:'demo'}],['search_dsh_plugins',{query:'Export notes'}]]) {
    const result = await call('tools/call',{name,arguments:args});
    assert.equal(result.structuredContent.results[0].name,'demo');
  }
  assert.deepEqual(urls.map(url=>new URL(url).pathname),['/index.json','/display.json']);
  assert.equal((await worker.fetch(new Request('https://mcp.dshopen.org/mcp',{headers:{origin:'https://example.org'}}),env)).status,403);
});
