import {loadPackedSchedule} from './schedule.js'
import {createTrackerHandler} from './server.js'

export default createTrackerHandler(loadPackedSchedule(),undefined,true)
