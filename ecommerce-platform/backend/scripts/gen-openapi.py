import re,json
src='src/routes/'
M=[('auth.routes.ts','r','/api/auth','Auth'),('public.routes.ts','r','/api','Storefront (public)'),
('customer.routes.ts','cartRouter','/api/cart','Cart'),('customer.routes.ts','r','/api/me','Customer'),
('seller.routes.ts','r','/api/seller','Seller portal'),('admin.routes.ts','r','/api/admin','Admin / Support portal'),
('ops.routes.ts','deliveryRouter','/api/delivery','Delivery portal'),('ops.routes.ts','uploadRouter','/api/uploads','Uploads'),('ops.routes.ts','paymentRouter','/api/payments','Payments')]
out=[]
for f,var,prefix,tag in M:
    t=open(src+f).read()
    for m in re.finditer(r"\b"+var+r"\.(get|post|put|patch|delete)\('([^']*)'",t):
        line=t[m.start():t.find('\n',m.start())]
        if tag in('Cart','Storefront (public)'): sec='optional'
        elif tag=='Payments': sec='none'
        elif tag=='Auth': sec='bearer' if 'authenticate' in line else 'none'
        else: sec='bearer'
        p=m.group(2); path=prefix if p=='/' else prefix+p
        out.append(dict(method=m.group(1),path=path,tag=tag,sec=sec))
t=open(src+'admin.routes.ts').read()
for m in re.finditer(r"r\.use\('(/[\w-]+)', crud\('(\w+)'",t):
    p='/api/admin'+m.group(1)
    for meth,sub in [('get',''),('post',''),('get','/{id}'),('put','/{id}'),('delete','/{id}')]:
        out.append(dict(method=meth,path=p+sub,tag='Admin / Support portal',sec='bearer'))
for o in out: o['path']=re.sub(r':(\w+)',r'{\1}',o['path'])
json.dump(out,open('src/docs/routes.generated.json','w'))
print(len(out),'operations')
