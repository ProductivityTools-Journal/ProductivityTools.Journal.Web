//export const PATH_BASE='http://192.168.1.51:8081/api/	';
export const PATH_MEETINGS_CONTROLER = 'Page';
export const PATH_MEETINGS_ACTION = 'List';
export const PATH_MEETINGS_SEARCH = 'Search';
export const PATH_MEETINGS_DATE = 'Date';
export const PATH_MEETING_ACTION = 'Meeting';
export const PATH_MEETING_UPDATE_MEETING= 'Update';
export const PATH_MEETING_NEW_MEETING= 'New';
export const PATH_MEETINGS_DELETE="Delete";

export const PATH_TREE_CONTROLER = 'Tree';
export const PATH_TREE_GET= 'Get';
export const PATH_TREE_ADDITEM='NewNode'
export const PATH_TREE_MOVEITEM='Move'
export const PATH_TREE_DELETE='Delete'
export const PATH_TREE_SET_INBOX_NAME = 'SetInboxName'
export const PATH_TREE_REMOVE_INBOX_NAME = 'RemoveInboxName'
export const PATH_TREE_SET_GETTASK_INBOX = 'SetGetTaskInbox'
export const PATH_TREE_REMOVE_GETTASK_INBOX = 'RemoveGetTaskInbox'
export const PATH_TREE_ARCHIVE = 'Archive'
export const PATH_TREE_UNARCHIVE = 'Unarchive'

export const PATH_GETTASK_CONTROLLER = 'GetTask'
export const PATH_GETTASK_INBOXES = 'Inboxes'
export const PATH_GETTASK_TASKS = 'Tasks'

//export const stsAuthority = 'http://192.168.0.51:8083/';


export const clientScope = 'openid profile ProductivityTools.Meetings.API';


const dev={
    clientId:"devmeetingsweb",
    PATH_BASE :'http://localhost:5002/api/',
    stsAuthority : 'https://identityserver.productivitytools.top:8010/',
    clientRoot : 'http://localhost:3000/',
 //   apiRoot : 'http://localhost:5002/'
}


const prod={
    clientId:"prodmeetingsweb",
    //PATH_BASE :'https://apijournal.productivitytools.top:8022/api/',
    PATH_BASE :'https://journal-api.productivitytools.top/api/',
    stsAuthority : 'https://identityserver.productivitytools.top:8010/',
    clientRoot : 'https://meetingsweb.z13.web.core.windows.net/',
  //  apiRoot : 'http://localhost:5002/'
}

export const config = process.env.NODE_ENV === 'development' ? prod : prod;