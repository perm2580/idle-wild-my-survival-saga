// 存档服务接口封装
// 基址使用相对路径，兼容 vite base './' 与反向代理子路径部署
const API_BASE = './api/saves'

async function request(path, options = {}) {
  let response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      headers: { 'Content-Type': 'application/json' },
      ...options,
    })
  } catch (error) {
    throw new Error(`无法连接存档服务: ${error.message}`)
  }

  let data = null
  try {
    data = await response.json()
  } catch {
    data = null
  }

  if (!response.ok) {
    const message = data?.error || `请求失败 (HTTP ${response.status})`
    throw new Error(message)
  }
  return data
}

// 获取全部档位状态
export const listSaves = () => request('', { method: 'GET' })

// 读取指定档位
export const readSave = (slot) => request(`/${slot}`, { method: 'GET' })

// 写入指定档位
export const writeSave = (slot, payload, meta) =>
  request(`/${slot}`, {
    method: 'PUT',
    body: JSON.stringify({ payload, meta }),
  })

// 删除指定档位
export const deleteSave = (slot) => request(`/${slot}`, { method: 'DELETE' })
