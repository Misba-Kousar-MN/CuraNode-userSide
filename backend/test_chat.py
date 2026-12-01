import requests, json, os
url='http://127.0.0.1:8001/api/chat'
payload={'message':'How does CuraNode work?','history':[]}
resp=requests.post(url,json=payload)
print('status', resp.status_code)
print('text', resp.text)
