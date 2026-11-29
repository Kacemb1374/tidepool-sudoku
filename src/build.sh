cd /home/user/tidepool && python3 -c "
s=open('app.html').read(); e=open('engine.js').read().replace(\"if (typeof module !== 'undefined') module.exports = ENGINE;\",'')
open('index.html','w').write(s.replace('/*__ENGINE__*/',e))"
