import requests, json, os, sys
# Ensure we load env for backend client (already loaded by server)
url='http://127.0.0.1:8001/api/chat'
payload={"message":"How does CuraNode work?","history":[],"context":{"pathname":"/"}}
resp = requests.post(url, json=payload)
print('Status', resp.status_code)
print('Response:', resp.text)
