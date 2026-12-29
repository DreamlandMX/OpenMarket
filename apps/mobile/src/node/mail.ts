/* 手机上代替 nodemailer。网页不能连邮件服务器 */
export const createTransport = () => { throw new Error('手机版不能直接发邮件，请改用 Telegram、Discord 这类方式，或者在电脑版里发'); };
